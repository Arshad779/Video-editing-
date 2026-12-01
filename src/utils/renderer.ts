import { COLOR_FILTERS, STICKERS_LIBRARY, TEXT_STYLE_TEMPLATES } from '../data/presets';
import type {
  CaptionItem,
  CarSpecConfig,
  ClipAnimationConfig,
  ComputedTimelineClip,
  IntroOutroBlockConfig,
  ProjectSettings,
  SpeedometerConfig,
  TextOverlayItem,
  TextStyleConfig,
  VisualClip,
} from '../types/editor';
import { mediaRegistry, seekVideoElement } from './mediaRegistry';
import {
  applyEasing,
  clamp,
  easeInOut,
  evaluateSpeedCurveProgress,
  interpolateClipKeyframes,
  interpolateNumberTrack,
} from './timelineMath';

const logoImageCache = new Map<string, HTMLImageElement>();
function getCachedLogoImage(dataUrl?: string): HTMLImageElement | null {
  if (!dataUrl) return null;
  let img = logoImageCache.get(dataUrl);
  if (!img) {
    img = new Image();
    img.src = dataUrl;
    if (logoImageCache.size > 16) {
      const firstKey = logoImageCache.keys().next().value;
      if (firstKey) logoImageCache.delete(firstKey);
    }
    logoImageCache.set(dataUrl, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

// Offscreen helper canvases reused without per-frame allocation leaks
const mkTmp = () => {
  const c = document.createElement('canvas');
  return { c, x: c.getContext('2d')! };
};

let tmpR: ReturnType<typeof mkTmp> | null = null;
let tmpC: ReturnType<typeof mkTmp> | null = null;
let tmpChroma: ReturnType<typeof mkTmp> | null = null;
let tmpSharp: ReturnType<typeof mkTmp> | null = null;
let grainCanvas: HTMLCanvasElement | null = null;
let grainPattern: CanvasPattern | null = null;

function ensureGrainCanvas(): HTMLCanvasElement {
  if (grainCanvas) return grainCanvas;
  grainCanvas = document.createElement('canvas');
  grainCanvas.width = 256;
  grainCanvas.height = 256;
  const x = grainCanvas.getContext('2d')!;
  const img = x.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return grainCanvas;
}

function getSourceTimeForClip(clip: VisualClip, localProgress: number): number {
  const clampedP = clamp(localProgress, 0, 1);
  if (clip.freezeFrame) {
    return clamp(clip.freezeAt, 0, Math.max(0.01, clip.sourceDuration - 0.02));
  }
  const effP =
    clip.speedMode === 'curve' && clip.speedCurve && clip.speedCurve.length >= 2
      ? evaluateSpeedCurveProgress(clip.speedCurve, clampedP)
      : clampedP;
  const speed = clamp(clip.speed || 1, 0.1, 8);
  const span = clip.dur * speed;
  const maxAvail = Math.max(0.05, clip.sourceDuration - clip.inPoint);
  const usedSpan = Math.min(span, maxAvail);
  const offset = clip.reversed
    ? (1 - effP) * usedSpan
    : effP * usedSpan;
  return clamp(
    clip.inPoint + offset,
    0,
    Math.max(0.01, clip.sourceDuration - 0.02)
  );
}

/**
 * Ensures all active video elements for time `t` are accurately seeked
 * before paused scrubbing or export frame capture.
 */
export async function prepareVideoFramesForTime(
  t: number,
  v1Timeline: ComputedTimelineClip[],
  v2Overlays: VisualClip[]
): Promise<void> {
  const tasks: Promise<void>[] = [];

  if (v1Timeline.length) {
    let idx = v1Timeline.findIndex((x) => t >= x.a && t < x.b);
    if (idx < 0) idx = v1Timeline.length - 1;
    const cur = v1Timeline[idx];
    if (cur.clip.kind === 'video') {
      const vid = mediaRegistry.getOrCreateClipVideo(cur.clip.id, cur.clip.assetId);
      if (vid && vid.readyState >= 1) {
        const want = getSourceTimeForClip(cur.clip, (t - cur.a) / cur.d);
        tasks.push(seekVideoElement(vid, want));
      }
    }
    if (idx > 0 && t - cur.a < cur.clip.trDur + 0.1) {
      const prev = v1Timeline[idx - 1];
      if (prev.clip.kind === 'video') {
        const vidPrev = mediaRegistry.getOrCreateClipVideo(
          prev.clip.id,
          prev.clip.assetId
        );
        if (vidPrev && vidPrev.readyState >= 1) {
          tasks.push(seekVideoElement(vidPrev, getSourceTimeForClip(prev.clip, 1)));
        }
      }
    }
  }

  for (const ov of v2Overlays) {
    if (t >= ov.startTime && t <= ov.startTime + ov.dur && ov.kind === 'video') {
      const vid = mediaRegistry.getOrCreateClipVideo(ov.id, ov.assetId);
      if (vid && vid.readyState >= 1) {
        const want = getSourceTimeForClip(ov, (t - ov.startTime) / Math.max(0.1, ov.dur));
        tasks.push(seekVideoElement(vid, want));
      }
    }
  }

  if (tasks.length) {
    await Promise.all(tasks);
  }
}

function calcMotion(
  fx: string,
  p: number,
  zoomStrength: number
): { s: number; dx: number; dy: number } {
  const A = zoomStrength;
  const e = easeInOut(p);
  const o = 1 - Math.pow(1 - p, 2);
  let s = 1;
  let dx = 0;
  let dy = 0;
  switch (fx) {
    case 'slowIn':
      s = 1 + A * 0.6 * e;
      break;
    case 'slowOut':
      s = 1 + A * 0.6 * (1 - e);
      break;
    case 'in':
      s = 1 + A * e;
      break;
    case 'out':
      s = 1 + A * (1 - e);
      break;
    case 'fastIn':
      s = 1 + A * 1.7 * o;
      break;
    case 'fastOut':
      s = 1 + A * 1.7 * (1 - o);
      break;
    case 'panL':
      s = 1 + A * 0.8;
      dx = 0.5 - e;
      break;
    case 'panR':
      s = 1 + A * 0.8;
      dx = e - 0.5;
      break;
    case 'panU':
      s = 1 + A * 0.8;
      dy = 0.5 - e;
      break;
    case 'panD':
      s = 1 + A * 0.8;
      dy = e - 0.5;
      break;
    case 'ken':
      s = 1 + A * e;
      dx = (0.5 - e) * 0.8;
      dy = (e - 0.5) * 0.4;
      break;
    case 'push':
      s = 1 + A * 1.1 * e;
      dy = -0.15 * e;
      break;
    case 'pull':
      s = 1 + A * 1.1 * (1 - e);
      dy = -0.15 * (1 - e);
      break;
    case 'close':
      s = 1 + A * 2.2 * e;
      dy = -0.1 * e;
      break;
    case 'sway':
      s = 1 + A * 0.9;
      dx = Math.sin(p * Math.PI * 2) * 0.35;
      break;
    case 'punchZoom': {
      const decay = Math.exp(-p * 5.2);
      s = 1 + A * (1.45 * decay + 0.35 * e);
      break;
    }
    case 'shakeZoom': {
      const decay = Math.exp(-p * 3.5);
      s = 1 + A * 1.3 * e;
      dx = Math.sin(p * 36) * 0.35 * decay;
      dy = Math.cos(p * 29) * 0.28 * decay;
      break;
    }
    default:
      s = 1 + A * e;
  }
  return { s, dx, dy };
}

interface ComputedClipAnimTransform {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  rotDeg: number;
  opacity: number;
  blurPx: number;
  glitchAmt: number;
  flashAmt: number;
}

function computeClipAnimTransform(
  cfg: ClipAnimationConfig | undefined,
  locSec: number,
  durSec: number,
  W: number,
  H: number
): ComputedClipAnimTransform {
  const out: ComputedClipAnimTransform = {
    scaleX: 1,
    scaleY: 1,
    offsetX: 0,
    offsetY: 0,
    rotDeg: 0,
    opacity: 1,
    blurPx: 0,
    glitchAmt: 0,
    flashAmt: 0,
  };
  if (!cfg) return out;
  const safeDur = Math.max(0.1, durSec);
  const loc = clamp(locSec, 0, safeDur);

  // In animation
  if (cfg.inAnim && cfg.inAnim !== 'none') {
    const inDur = Math.min(safeDur * 0.78, Math.max(0.08, cfg.inDur || 0.45));
    if (loc < inDur) {
      const p = clamp(loc / inDur, 0, 1);
      const e = applyEasing(p, cfg.easing);
      switch (cfg.inAnim) {
        case 'fade':
        case 'fadeSlow':
          out.opacity *= e;
          break;
        case 'zoomIn':
          out.scaleX *= 0.65 + 0.35 * e;
          out.scaleY *= 0.65 + 0.35 * e;
          out.opacity *= clamp(p * 2.2, 0, 1);
          break;
        case 'zoomOutIn':
          out.scaleX *= 1.45 - 0.45 * e;
          out.scaleY *= 1.45 - 0.45 * e;
          out.opacity *= clamp(p * 2.2, 0, 1);
          break;
        case 'punchZoom': {
          const bump = Math.sin(p * Math.PI) * 0.24;
          out.scaleX *= 1.28 - 0.28 * e + bump;
          out.scaleY *= 1.28 - 0.28 * e + bump;
          break;
        }
        case 'whipZoom': {
          const fast = 1 - Math.pow(1 - p, 3);
          out.scaleX *= 2.1 - 1.1 * fast;
          out.scaleY *= 2.1 - 1.1 * fast;
          out.blurPx += (1 - fast) * 14;
          out.opacity *= clamp(p * 3, 0, 1);
          break;
        }
        case 'kenBurns':
          out.scaleX *= 1 + 0.12 * e;
          out.scaleY *= 1 + 0.12 * e;
          out.offsetX += (0.5 - e) * W * 0.04;
          out.opacity *= clamp(p * 2, 0, 1);
          break;
        case 'shakeZoom': {
          const dec = Math.exp(-p * 3.8);
          out.scaleX *= 0.8 + 0.2 * e + 0.12 * dec;
          out.scaleY *= 0.8 + 0.2 * e + 0.12 * dec;
          out.offsetX += Math.sin(p * 32) * W * 0.025 * dec;
          out.offsetY += Math.cos(p * 27) * H * 0.02 * dec;
          break;
        }
        case 'slideLeft':
          out.offsetX += (1 - e) * W * 0.42;
          out.opacity *= clamp(p * 2.5, 0, 1);
          break;
        case 'slideRight':
          out.offsetX -= (1 - e) * W * 0.42;
          out.opacity *= clamp(p * 2.5, 0, 1);
          break;
        case 'slideUp':
          out.offsetY += (1 - e) * H * 0.38;
          out.opacity *= clamp(p * 2.5, 0, 1);
          break;
        case 'slideDown':
          out.offsetY -= (1 - e) * H * 0.38;
          out.opacity *= clamp(p * 2.5, 0, 1);
          break;
        case 'whipLeft':
          out.offsetX += (1 - e) * W * 0.72;
          out.blurPx += (1 - e) * 14;
          out.opacity *= clamp(p * 3.2, 0, 1);
          break;
        case 'whipRight':
          out.offsetX -= (1 - e) * W * 0.72;
          out.blurPx += (1 - e) * 14;
          out.opacity *= clamp(p * 3.2, 0, 1);
          break;
        case 'spin':
          out.rotDeg += (1 - e) * 180;
          out.scaleX *= 0.45 + 0.55 * e;
          out.scaleY *= 0.45 + 0.55 * e;
          out.opacity *= clamp(p * 2, 0, 1);
          break;
        case 'spinCCW':
          out.rotDeg -= (1 - e) * 180;
          out.scaleX *= 0.45 + 0.55 * e;
          out.scaleY *= 0.45 + 0.55 * e;
          out.opacity *= clamp(p * 2, 0, 1);
          break;
        case 'vortexIn':
          out.rotDeg += (1 - e) * 360;
          out.scaleX *= 0.2 + 0.8 * e;
          out.scaleY *= 0.2 + 0.8 * e;
          out.blurPx += (1 - e) * 8;
          out.opacity *= clamp(p * 2.2, 0, 1);
          break;
        case 'bounce': {
          const b = applyEasing(p, 'spring');
          out.scaleX *= 0.6 + 0.4 * b;
          out.scaleY *= 0.6 + 0.4 * b;
          out.opacity *= clamp(p * 2.5, 0, 1);
          break;
        }
        case 'elasticDrop': {
          const b = applyEasing(p, 'spring');
          out.offsetY -= (1 - b) * H * 0.34;
          out.opacity *= clamp(p * 2.5, 0, 1);
          break;
        }
        case 'springUp': {
          const b = applyEasing(p, 'spring');
          out.offsetY += (1 - b) * H * 0.32;
          out.scaleX *= 0.85 + 0.15 * b;
          out.scaleY *= 0.85 + 0.15 * b;
          out.opacity *= clamp(p * 2.5, 0, 1);
          break;
        }
        case 'flip':
          out.scaleX *= Math.max(0.06, Math.abs(Math.cos((1 - e) * Math.PI * 0.5)));
          out.opacity *= clamp(p * 2, 0, 1);
          break;
        case 'flipY':
          out.scaleY *= Math.max(0.06, Math.abs(Math.cos((1 - e) * Math.PI * 0.5)));
          out.opacity *= clamp(p * 2, 0, 1);
          break;
        case 'glitchIn':
          out.glitchAmt = Math.max(out.glitchAmt, (1 - p) * 0.9);
          out.offsetX += Math.sin(p * 48) * W * 0.025 * (1 - p);
          out.opacity *= clamp(p * 3, 0, 1);
          break;
        case 'blurToSharp':
          out.blurPx += (1 - e) * 18;
          out.scaleX *= 1.08 - 0.08 * e;
          out.scaleY *= 1.08 - 0.08 * e;
          out.opacity *= clamp(p * 2, 0, 1);
          break;
        case 'flashIn':
          out.flashAmt = Math.max(out.flashAmt, (1 - p) * 0.85);
          out.scaleX *= 1.08 - 0.08 * e;
          out.scaleY *= 1.08 - 0.08 * e;
          break;
        case 'curtainOpen':
          out.scaleY *= 0.08 + 0.92 * e;
          out.opacity *= clamp(p * 2.2, 0, 1);
          break;
      }
    }
  }

  // Out animation
  if (cfg.outAnim && cfg.outAnim !== 'none') {
    const outDur = Math.min(safeDur * 0.78, Math.max(0.08, cfg.outDur || 0.4));
    const rem = safeDur - loc;
    if (rem < outDur) {
      const p = clamp(1 - rem / outDur, 0, 1); // 0 -> 1 toward end
      const e = applyEasing(p, cfg.easing);
      switch (cfg.outAnim) {
        case 'fade':
        case 'fadeSlow':
          out.opacity *= 1 - e;
          break;
        case 'zoomOut':
          out.scaleX *= 1 + 0.45 * e;
          out.scaleY *= 1 + 0.45 * e;
          out.opacity *= 1 - e;
          break;
        case 'whipZoomOut':
          out.scaleX *= 1 + 0.95 * e;
          out.scaleY *= 1 + 0.95 * e;
          out.blurPx += e * 14;
          out.opacity *= 1 - e;
          break;
        case 'slideLeft':
          out.offsetX -= e * W * 0.42;
          out.opacity *= 1 - e * 0.8;
          break;
        case 'slideRight':
          out.offsetX += e * W * 0.42;
          out.opacity *= 1 - e * 0.8;
          break;
        case 'slideUp':
          out.offsetY -= e * H * 0.38;
          out.opacity *= 1 - e * 0.8;
          break;
        case 'slideDown':
          out.offsetY += e * H * 0.38;
          out.opacity *= 1 - e * 0.8;
          break;
        case 'whipLeft':
          out.offsetX -= e * W * 0.72;
          out.blurPx += e * 14;
          out.opacity *= 1 - e;
          break;
        case 'spin':
          out.rotDeg -= e * 180;
          out.scaleX *= Math.max(0.05, 1 - 0.5 * e);
          out.scaleY *= Math.max(0.05, 1 - 0.5 * e);
          out.opacity *= 1 - e;
          break;
        case 'spinCCW':
          out.rotDeg += e * 180;
          out.scaleX *= Math.max(0.05, 1 - 0.5 * e);
          out.scaleY *= Math.max(0.05, 1 - 0.5 * e);
          out.opacity *= 1 - e;
          break;
        case 'shrink':
          out.scaleX *= Math.max(0.04, 1 - 0.85 * e);
          out.scaleY *= Math.max(0.04, 1 - 0.85 * e);
          out.opacity *= 1 - e;
          break;
        case 'flipOut':
          out.scaleX *= Math.max(0.05, Math.abs(Math.cos(e * Math.PI * 0.5)));
          out.opacity *= 1 - e * 0.85;
          break;
        case 'blurOut':
          out.blurPx += e * 18;
          out.opacity *= 1 - e;
          break;
        case 'glitchOut':
          out.glitchAmt = Math.max(out.glitchAmt, e * 0.9);
          out.offsetX += Math.sin(p * 42) * W * 0.025 * e;
          out.opacity *= 1 - e * 0.9;
          break;
      }
    }
  }

  // Combo/Loop animation
  if (cfg.comboAnim && cfg.comboAnim !== 'none') {
    const str = clamp((cfg.comboIntensity ?? 60) / 100, 0, 1.5);
    const prog = clamp(loc / safeDur, 0, 1);
    switch (cfg.comboAnim) {
      case 'pulse': {
        const sc = 1 + Math.sin(loc * 5.5) * 0.06 * str;
        out.scaleX *= sc;
        out.scaleY *= sc;
        break;
      }
      case 'pulseZoom': {
        const sc = 1 + Math.abs(Math.sin(loc * 4.2)) * 0.14 * str;
        out.scaleX *= sc;
        out.scaleY *= sc;
        break;
      }
      case 'heartbeat': {
        const cyc = (loc * 1.4) % 1;
        const beat =
          cyc < 0.18
            ? Math.sin((cyc / 0.18) * Math.PI) * 0.12
            : cyc > 0.24 && cyc < 0.42
            ? Math.sin(((cyc - 0.24) / 0.18) * Math.PI) * 0.08
            : 0;
        const sc = 1 + beat * str;
        out.scaleX *= sc;
        out.scaleY *= sc;
        break;
      }
      case 'shake':
        out.offsetX += Math.sin(loc * 34) * W * 0.012 * str;
        out.offsetY += Math.cos(loc * 29) * H * 0.012 * str;
        break;
      case 'shakeZoom': {
        const sc = 1 + 0.09 * str * prog + Math.abs(Math.sin(loc * 6)) * 0.04 * str;
        out.scaleX *= sc;
        out.scaleY *= sc;
        out.offsetX += Math.sin(loc * 36) * W * 0.01 * str;
        out.offsetY += Math.cos(loc * 30) * H * 0.01 * str;
        break;
      }
      case 'float':
        out.offsetY += Math.sin(loc * 2.6) * H * 0.025 * str;
        break;
      case 'swing':
        out.rotDeg += Math.sin(loc * 3.2) * 4.5 * str;
        break;
      case 'wobble':
        out.rotDeg += Math.sin(loc * 8) * 3.2 * str;
        out.offsetX += Math.cos(loc * 6.5) * W * 0.01 * str;
        break;
      case 'rubber': {
        const squash = Math.sin(loc * 5) * 0.09 * str;
        out.scaleX *= 1 + squash;
        out.scaleY *= 1 - squash * 0.8;
        break;
      }
      case 'glitchLoop':
        if (Math.sin(loc * 17) > 0.55) {
          out.glitchAmt = Math.max(out.glitchAmt, 0.55 * str);
          out.offsetX += Math.sin(loc * 70) * W * 0.016 * str;
        }
        break;
      case 'flicker':
        if (Math.sin(loc * 22) > 0.6) {
          out.flashAmt = Math.max(out.flashAmt, 0.35 * str);
          out.opacity *= 0.85;
        }
        break;
      case 'slowZoomLoop': {
        const sc = 1 + 0.16 * str * prog;
        out.scaleX *= sc;
        out.scaleY *= sc;
        break;
      }
      case 'slowZoomOutLoop': {
        const sc = 1 + 0.16 * str * (1 - prog);
        out.scaleX *= sc;
        out.scaleY *= sc;
        break;
      }
      case 'kenBurnsLoop': {
        const sc = 1 + 0.14 * str * prog;
        out.scaleX *= sc;
        out.scaleY *= sc;
        out.offsetX += (0.5 - prog) * W * 0.05 * str;
        out.offsetY += (prog - 0.5) * H * 0.025 * str;
        break;
      }
      case 'panLeftLoop':
        out.scaleX *= 1 + 0.1 * str;
        out.scaleY *= 1 + 0.1 * str;
        out.offsetX += (0.5 - prog) * W * 0.08 * str;
        break;
      case 'panRightLoop':
        out.scaleX *= 1 + 0.1 * str;
        out.scaleY *= 1 + 0.1 * str;
        out.offsetX += (prog - 0.5) * W * 0.08 * str;
        break;
    }
  }

  return out;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  if (Number.isNaN(n)) return [0, 255, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function applyChromaKey(
  source: CanvasImageSource,
  sw: number,
  sh: number,
  colorHex: string,
  similarity: number,
  smoothness: number
): HTMLCanvasElement {
  if (!tmpChroma) tmpChroma = mkTmp();
  // Cap chroma processing size for smooth real-time playback
  const maxSide = 640;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const cw = Math.max(2, Math.round(sw * scale));
  const ch = Math.max(2, Math.round(sh * scale));
  if (tmpChroma.c.width !== cw || tmpChroma.c.height !== ch) {
    tmpChroma.c.width = cw;
    tmpChroma.c.height = ch;
  }
  const cctx = tmpChroma.x;
  cctx.clearRect(0, 0, cw, ch);
  cctx.drawImage(source, 0, 0, cw, ch);
  const imgData = cctx.getImageData(0, 0, cw, ch);
  const d = imgData.data;
  const [kr, kg, kb] = hexToRgb(colorHex);
  const thresh = (similarity / 100) * 220 + 18;
  const soft = Math.max(8, (smoothness / 100) * 90);

  for (let i = 0; i < d.length; i += 4) {
    const dr = d[i] - kr;
    const dg = d[i + 1] - kg;
    const db = d[i + 2] - kb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist < thresh) {
      d[i + 3] = 0;
    } else if (dist < thresh + soft) {
      const alphaFactor = (dist - thresh) / soft;
      d[i + 3] = Math.round(d[i + 3] * alphaFactor);
    }
  }
  cctx.putImageData(imgData, 0, 0);
  return tmpChroma.c;
}

function applySharpen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  amount: number
): void {
  if (amount <= 0) return;
  if (!tmpSharp) tmpSharp = mkTmp();
  const scale = Math.min(1, 640 / Math.max(w, h));
  const sw = Math.max(4, Math.round(w * scale));
  const sh = Math.max(4, Math.round(h * scale));
  if (tmpSharp.c.width !== sw || tmpSharp.c.height !== sh) {
    tmpSharp.c.width = sw;
    tmpSharp.c.height = sh;
  }
  tmpSharp.x.drawImage(ctx.canvas, 0, 0, sw, sh);
  const src = tmpSharp.x.getImageData(0, 0, sw, sh);
  const dst = tmpSharp.x.createImageData(sw, sh);
  const s = src.data;
  const d = dst.data;
  const k = (amount / 100) * 0.85;

  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const i = (y * sw + x) * 4;
      for (let c = 0; c < 3; c++) {
        const val =
          s[i + c] * (1 + 4 * k) -
          k *
            (s[((y - 1) * sw + x) * 4 + c] +
              s[((y + 1) * sw + x) * 4 + c] +
              s[(y * sw + (x - 1)) * 4 + c] +
              s[(y * sw + (x + 1)) * 4 + c]);
        d[i + c] = clamp(val, 0, 255);
      }
      d[i + 3] = s[i + 3];
    }
  }
  tmpSharp.x.putImageData(dst, 0, 0);
  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.drawImage(tmpSharp.c, 0, 0, w, h);
  ctx.restore();
}

function scaleCssFilter(css: string, strength01: number): string {
  if (!css || css === 'none' || strength01 <= 0.01) return '';
  if (strength01 >= 0.99) return css;
  return css.replace(/([a-z-]+)\(([^)]+)\)/gi, (_full, fn: string, rawVal: string) => {
    const val = parseFloat(rawVal);
    if (Number.isNaN(val)) return `${fn}(${rawVal})`;
    const lower = fn.toLowerCase();
    if (lower === 'contrast' || lower === 'saturate' || lower === 'brightness') {
      const scaled = 1 + (val - 1) * strength01;
      return `${fn}(${scaled.toFixed(2)})`;
    }
    if (lower === 'sepia' || lower === 'grayscale') {
      const scaled = val * strength01;
      return `${fn}(${scaled.toFixed(2)})`;
    }
    if (lower === 'hue-rotate') {
      const scaled = val * strength01;
      return `${fn}(${scaled.toFixed(1)}deg)`;
    }
    return `${fn}(${rawVal})`;
  });
}

function getEffectiveGrade(clip: VisualClip, settings: ProjectSettings) {
  const m = settings.masterColor;
  const autoEn = Boolean(clip.autoEnhance || m?.autoEnhance);
  const bright = (clip.brightness || 0) + (m?.brightness || 0);
  const cont = (clip.contrast || 0) + (m?.contrast || 0) + (autoEn ? 12 : 0);
  const sat = (clip.saturation || 0) + (m?.saturation || 0) + (autoEn ? 14 : 0);
  const temp = (clip.temperature || 0) + (m?.temperature || 0);
  const tint = (clip.tint || 0) + (m?.tint || 0);
  const hl = (clip.highlights || 0) + (m?.highlights || 0) + (autoEn ? 6 : 0);
  const sh = (clip.shadows || 0) + (m?.shadows || 0) + (autoEn ? 8 : 0);
  const clarify = (clip.clarity || 0) + (m?.clarity || 0) + (autoEn ? 22 : 0);
  const denoise = (clip.denoise || 0) + (m?.denoise || 0);
  const sharpen = Math.min(
    100,
    Math.max(clip.sharpen || 0, m?.sharpen || 0, autoEn ? 26 : 0) + clarify * 0.25
  );
  const vig = Math.min(100, (clip.vignette || 0) + (m?.vignette || 0));
  return { bright, cont, sat, temp, tint, hl, sh, clarify, denoise, sharpen, vig, exp: clip.exposure || 0 };
}

function buildClipFilterCss(
  clip: VisualClip,
  settings: ProjectSettings,
  extraBlurPx: number
): string {
  const parts: string[] = [];
  const activeFilter =
    clip.filter && clip.filter !== 'inherit' ? clip.filter : settings.filter;
  const filterCss = COLOR_FILTERS[activeFilter]?.css;
  const fStr =
    clip.filter && clip.filter !== 'inherit'
      ? clip.filterStrength / 100
      : settings.filterStrength / 100;

  if (filterCss && filterCss !== 'none' && fStr > 0.01) {
    const scaled = scaleCssFilter(filterCss, fStr);
    if (scaled) parts.push(scaled);
  }

  const g = getEffectiveGrade(clip, settings);

  const bright = clamp(
    1 + (g.bright + g.exp * 0.65 + g.hl * 0.22 + g.sh * 0.25) / 100,
    0.1,
    2.8
  );
  const cont = clamp(
    1 + (g.cont + g.hl * 0.15 - g.sh * 0.12 + g.clarify * 0.18) / 100,
    0.2,
    2.8
  );
  const sat = clamp(1 + (g.sat + g.clarify * 0.08) / 100, 0, 3);
  if (Math.abs(bright - 1) > 0.01) parts.push(`brightness(${bright.toFixed(2)})`);
  if (Math.abs(cont - 1) > 0.01) parts.push(`contrast(${cont.toFixed(2)})`);
  if (Math.abs(sat - 1) > 0.01) parts.push(`saturate(${sat.toFixed(2)})`);

  if (g.temp > 2) {
    parts.push(`sepia(${clamp(g.temp / 180, 0, 0.45).toFixed(2)})`);
  } else if (g.temp < -2) {
    parts.push(`hue-rotate(${clamp(g.temp * 0.35, -35, 0).toFixed(0)}deg)`);
  }
  if (Math.abs(g.tint) > 2) {
    parts.push(`hue-rotate(${clamp(g.tint * 0.35, -35, 35).toFixed(0)}deg)`);
  }

  const denoiseBlur = g.denoise > 0 ? clamp((g.denoise / 100) * 1.15, 0, 1.2) : 0;
  const totalBlur = Math.max(0, clip.blur + extraBlurPx + denoiseBlur);
  if (totalBlur > 0.2) parts.push(`blur(${totalBlur.toFixed(1)}px)`);

  return parts.length ? parts.join(' ') : 'none';
}

function drawVisualSource(
  ctx: CanvasRenderingContext2D,
  clip: VisualClip,
  localProgress: number,
  fx: string,
  settings: ProjectSettings,
  extraBlurPx: number,
  isOverlay: boolean
): void {
  const asset = mediaRegistry.getAsset(clip.assetId);
  if (!asset) return;

  let source: CanvasImageSource | null = null;
  let iw = 0;
  let ih = 0;

  if (clip.kind === 'video') {
    const vid = mediaRegistry.getOrCreateClipVideo(clip.id, clip.assetId);
    if (!vid || vid.readyState < 2) return;
    const want = getSourceTimeForClip(clip, localProgress);
    if (!vid.seeking && Math.abs(vid.currentTime - want) > 0.14) {
      try {
        vid.currentTime = want;
      } catch {
        // ignore seek timing race
      }
    }
    source = vid;
    iw = vid.videoWidth || asset.width || 1280;
    ih = vid.videoHeight || asset.height || 720;
  } else {
    if (!asset.bitmap) return;
    source = asset.bitmap;
    iw = asset.bitmap.width;
    ih = asset.bitmap.height;
  }

  if (!source || !iw || !ih) return;

  if (clip.chromaKey?.enabled) {
    source = applyChromaKey(
      source,
      iw,
      ih,
      clip.chromaKey.color,
      clip.chromaKey.similarity,
      clip.chromaKey.smoothness
    );
  }

  const W = ctx.canvas.width;
  const H = ctx.canvas.height;

  // Per-clip extra motion effects (slowZoom, dynamicZoom, smoothPan)
  let extraScale = 1;
  let extraDx = 0;
  let extraDy = 0;
  let extraBlur = extraBlurPx;

  for (const ef of clip.effects) {
    if (!ef.enabled) continue;
    const sNorm = ef.strength / 100;
    const inDur =
      ef.duration <= 0
        ? 1
        : clamp(1 - (localProgress * clip.dur) / ef.duration, 0, 1);

    if (ef.id === 'slowZoom') {
      extraScale += 0.18 * sNorm * localProgress;
    } else if (ef.id === 'dynamicZoom') {
      extraScale += 0.35 * sNorm * inDur;
    } else if (ef.id === 'smoothPan') {
      extraDx += (localProgress - 0.5) * 0.25 * sNorm;
    } else if (ef.id === 'blur') {
      extraBlur += 14 * sNorm;
    } else if (ef.id === 'motionBlur') {
      extraBlur += 10 * sNorm * inDur;
    } else if (ef.id === 'lensBlur') {
      extraBlur += 14 * sNorm * inDur;
    }
  }

  const kf = interpolateClipKeyframes(clip, clamp(localProgress, 0, 1));
  const animT = computeClipAnimTransform(
    clip.clipAnim,
    clamp(localProgress, 0, 1) * clip.dur,
    clip.dur,
    W,
    H
  );
  extraBlur += animT.blurPx;

  const stabNorm = clamp((clip.stabilize || 0) / 100, 0, 1);
  const stabScale = stabNorm > 0.02 ? 1 + stabNorm * 0.14 : 1;
  const stabX = stabNorm > 0.02 ? Math.sin(localProgress * Math.PI * 3) * (W * 0.008 * stabNorm) : 0;
  const stabY = stabNorm > 0.02 ? Math.cos(localProgress * Math.PI * 2.5) * (H * 0.008 * stabNorm) : 0;

  const subjectPanNorm = clip.subjectFollowPan?.length
    ? interpolateNumberTrack(clip.subjectFollowPan, localProgress)
    : 0;

  const m = calcMotion(fx, clamp(localProgress, 0, 1), settings.zoomStrength);
  const crop = clip.crop || { x: 0, y: 0, w: 1, h: 1 };
  const sx = clamp(crop.x, 0, 0.9) * iw;
  const sy = clamp(crop.y, 0, 0.9) * ih;
  const sw = Math.max(16, clamp(crop.w, 0.1, 1 - crop.x) * iw);
  const sh = Math.max(16, clamp(crop.h, 0.1, 1 - crop.y) * ih);

  ctx.save();
  ctx.globalAlpha *= clamp(kf.opacity / 100, 0, 1) * animT.opacity;
  ctx.filter = buildClipFilterCss(clip, settings, extraBlur);

  const userOffsetX = kf.posX * (W / 1000) + animT.offsetX + stabX;
  const userOffsetY = kf.posY * (H / 1000) + animT.offsetY + stabY;
  const totalRot = kf.rotation + animT.rotDeg;

  if (isOverlay) {
    // Picture-in-Picture / Overlay placement
    const boxW = W * clamp(kf.scale, 0.1, 2.5) * animT.scaleX;
    const boxH = boxW * (sh / sw) * (animT.scaleY / Math.max(0.01, animT.scaleX));
    const cx = W * clamp(clip.pipX, 0, 1) + userOffsetX;
    const cy = H * clamp(clip.pipY, 0, 1) + userOffsetY;
    ctx.translate(cx, cy);
    if (totalRot) ctx.rotate((totalRot * Math.PI) / 180);
    ctx.scale(clip.flipH ? -1 : 1, clip.flipV ? -1 : 1);
    ctx.drawImage(source, sx, sy, sw, sh, -boxW / 2, -boxH / 2, boxW, boxH);
  } else {
    const baseCover = Math.max(W / sw, H / sh);
    const totalScaleX = baseCover * m.s * extraScale * stabScale * clamp(kf.scale, 0.15, 4) * animT.scaleX;
    const totalScaleY = baseCover * m.s * extraScale * stabScale * clamp(kf.scale, 0.15, 4) * animT.scaleY;
    const dw = sw * totalScaleX;
    const dh = sh * totalScaleY;
    const excessW = Math.max(0, dw - W);
    const panX = clamp((m.dx + extraDx) * excessW - subjectPanNorm * (excessW * 0.5), -excessW * 0.5, excessW * 0.5);
    const panY = (m.dy + extraDy) * Math.max(0, dh - H);

    ctx.translate(W / 2 + panX + userOffsetX, H / 2 + panY + userOffsetY);
    if (totalRot) ctx.rotate((totalRot * Math.PI) / 180);
    ctx.scale(clip.flipH ? -1 : 1, clip.flipV ? -1 : 1);
    ctx.drawImage(source, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  }

  ctx.restore();
  ctx.filter = 'none';

  // Filter split-tone / LUT overlay gradient pass
  const activeFilter =
    clip.filter && clip.filter !== 'inherit' ? clip.filter : settings.filter;
  const filterMeta = COLOR_FILTERS[activeFilter];
  const fStr =
    (clip.filter && clip.filter !== 'inherit'
      ? clip.filterStrength
      : settings.filterStrength) / 100;
  if (filterMeta?.overlay && !isOverlay && fStr > 0.02) {
    const ov = filterMeta.overlay;
    ctx.save();
    ctx.globalCompositeOperation = ov.blend;
    ctx.globalAlpha = clamp(ov.alpha * fStr, 0, 0.65);
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, ov.c1);
    grad.addColorStop(1, ov.c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // Color wheel grading pass (subtle tint from Inspector RGB wheel)
  const cwSat = clip.colorWheelSat || 0;
  if (cwSat > 2 && !isOverlay) {
    const cwHue = clip.colorWheelHue || 0;
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `hsla(${cwHue}, 85%, 52%, ${clamp((cwSat / 100) * 0.42, 0, 0.45).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  const g = getEffectiveGrade(clip, settings);

  // Temperature (Blue <-> Amber) and Tint (Green <-> Magenta) color balance passes
  if (Math.abs(g.temp) > 3 && !isOverlay) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle =
      g.temp > 0
        ? `rgba(255, 165, 70, ${clamp((g.temp / 100) * 0.28, 0, 0.28).toFixed(3)})`
        : `rgba(70, 165, 255, ${clamp((-g.temp / 100) * 0.28, 0, 0.28).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  if (Math.abs(g.tint) > 3 && !isOverlay) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle =
      g.tint > 0
        ? `rgba(235, 85, 220, ${clamp((g.tint / 100) * 0.24, 0, 0.24).toFixed(3)})`
        : `rgba(65, 220, 130, ${clamp((-g.tint / 100) * 0.24, 0, 0.24).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  if (g.sharpen > 4 && !isOverlay) {
    applySharpen(ctx, W, H, g.sharpen);
  }

  if (animT.glitchAmt > 0.04 && !isOverlay) {
    glitchStrips(ctx, animT.glitchAmt);
  }
  if (animT.flashAmt > 0.02 && !isOverlay) {
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = clamp(animT.flashAmt, 0, 0.9);
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

function glitchStrips(ctx: CanvasRenderingContext2D, amount: number): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  for (let n = 0; n < 7; n++) {
    const y = Math.random() * H;
    const h = H * (0.02 + Math.random() * 0.07);
    ctx.drawImage(
      ctx.canvas,
      0,
      y,
      W,
      h,
      (Math.random() - 0.5) * W * 0.28 * amount,
      y,
      W,
      h
    );
  }
}

function rgbSplit(ctx: CanvasRenderingContext2D, d: number): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  if (!tmpR) tmpR = mkTmp();
  if (!tmpC) tmpC = mkTmp();
  for (const t of [tmpR, tmpC]) {
    if (t.c.width !== W || t.c.height !== H) {
      t.c.width = W;
      t.c.height = H;
    }
    t.x.globalCompositeOperation = 'source-over';
    t.x.drawImage(ctx.canvas, 0, 0);
    t.x.globalCompositeOperation = 'multiply';
    t.x.fillStyle = t === tmpR ? '#f00' : '#0ff';
    t.x.fillRect(0, 0, W, H);
  }
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(tmpR.c, d, 0);
  ctx.drawImage(tmpC.c, -d, 0);
  ctx.restore();
}

function renderTransition(
  ctx: CanvasRenderingContext2D,
  kind: string,
  e: number,
  drawPrev: (() => void) | null,
  drawCurr: (extraBlur?: number) => void
): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const E = easeInOut(e);
  if (!drawPrev || e >= 1 || kind === 'cut') {
    drawCurr(0);
    return;
  }

  switch (kind) {
    case 'dissolve':
      drawPrev();
      ctx.save();
      ctx.globalAlpha = E;
      drawCurr(0);
      ctx.restore();
      break;
    case 'zoom':
      drawPrev();
      ctx.save();
      ctx.globalAlpha = E;
      ctx.translate(W / 2, H / 2);
      ctx.scale(1.4 - 0.4 * E, 1.4 - 0.4 * E);
      ctx.translate(-W / 2, -H / 2);
      drawCurr(0);
      ctx.restore();
      break;
    case 'slide':
    case 'swipe':
      drawPrev();
      ctx.save();
      ctx.translate(W * (1 - E), 0);
      drawCurr(0);
      ctx.restore();
      break;
    case 'whippan': {
      const mb = Math.round(20 * Math.sin(Math.PI * e));
      drawPrev();
      ctx.save();
      ctx.translate(-W * (1 - E) * 0.9, 0);
      drawCurr(mb);
      ctx.restore();
      break;
    }
    case 'motionblur': {
      const mb = Math.round(14 * Math.sin(Math.PI * e));
      drawPrev();
      ctx.save();
      ctx.translate(W * (1 - E), 0);
      drawCurr(mb);
      ctx.restore();
      break;
    }
    case 'flash':
      if (e < 0.5) drawPrev();
      else drawCurr(0);
      ctx.save();
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = 1 - Math.abs(2 * e - 1);
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    case 'spin':
      drawPrev();
      ctx.save();
      ctx.globalAlpha = E;
      ctx.translate(W / 2, H / 2);
      ctx.rotate((1 - E) * 0.6);
      ctx.scale(1.3 - 0.3 * E, 1.3 - 0.3 * E);
      ctx.translate(-W / 2, -H / 2);
      drawCurr(0);
      ctx.restore();
      break;
    case 'wipe':
      drawPrev();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W * E, H);
      ctx.clip();
      drawCurr(0);
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(W * E - 3, 0, 6, H);
      break;
    case 'glitch':
      if (e < 0.5) drawPrev();
      else drawCurr(0);
      glitchStrips(ctx, 1);
      break;
    case 'blur': {
      const b = Math.round(18 * Math.sin(Math.PI * e));
      if (e < 0.5) drawPrev();
      else drawCurr(b);
      break;
    }
    case 'lightleak': {
      drawPrev();
      ctx.save();
      ctx.globalAlpha = E;
      drawCurr(0);
      ctx.restore();
      const a = Math.sin(Math.PI * e);
      const cx = W * (0.2 + 0.6 * e);
      const g = ctx.createRadialGradient(cx, H * 0.4, 0, cx, H * 0.4, W * 0.8);
      g.addColorStop(0, `rgba(255,170,60,${0.9 * a})`);
      g.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    default:
      drawPrev();
      ctx.save();
      ctx.globalAlpha = e;
      drawCurr(0);
      ctx.restore();
  }
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function wrapWords(
  ctx: CanvasRenderingContext2D,
  words: string[],
  maxW: number
): string[][] {
  const lines: string[][] = [];
  let cur: string[] = [];
  for (const w of words) {
    const test = [...cur, w].join(' ');
    if (ctx.measureText(test).width > maxW && cur.length) {
      lines.push(cur);
      cur = [w];
    } else {
      cur.push(w);
    }
  }
  if (cur.length) lines.push(cur);
  return lines;
}

export function drawStyledText(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  style: TextStyleConfig,
  enterProgress: number,
  karaokeProgress: number,
  exitProgress = 1,
  activeWordIdxOverride?: number
): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const T = TEXT_STYLE_TEMPLATES[style.tplId] || TEXT_STYLE_TEMPLATES.yellow;
  const fs = Math.round(Math.min(W, H) * style.size);
  let text = T.up ? rawText.toUpperCase() : rawText;
  const rtl = /[\u0590-\u08FF]/.test(text);
  const isHindi = /[\u0900-\u097F]/.test(text);

  if (style.anim === 'type') {
    text = text.slice(0, Math.max(1, Math.ceil(text.length * clamp(enterProgress, 0, 1))));
  }

  ctx.save();
  const fontStack = rtl
    ? `"Noto Sans Arabic", "${style.font}", "Plus Jakarta Sans", Inter, sans-serif`
    : isHindi
    ? `"Noto Sans Devanagari", "${style.font}", "Plus Jakarta Sans", Inter, sans-serif`
    : `"${style.font}", "Plus Jakarta Sans", Inter, "Noto Sans Arabic", "Noto Sans Devanagari", sans-serif`;
  ctx.font = `${T.w} ${fs}px ${fontStack}`;
  try {
    (ctx as unknown as { letterSpacing: string }).letterSpacing =
      rtl || isHindi ? '0px' : `${(T.ls || 0) * fs}px`;
  } catch {
    // ignore unsupported letterSpacing
  }
  try {
    ctx.direction = rtl ? 'rtl' : 'ltr';
  } catch {
    // ignore unsupported direction
  }
  ctx.textBaseline = 'middle';

  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) {
    ctx.restore();
    return;
  }

  const lines = wrapWords(ctx, words, W * 0.86);
  const lh = fs * 1.38;
  const th = lines.length * lh;
  const e = easeInOut(clamp(enterProgress, 0, 1));
  const xc = clamp(W * (style.x ?? 0.5), W * 0.04, W * 0.96);
  const yc = clamp(H * style.y, H * 0.04, H * 0.96);
  const alignMode = style.align || 'center';

  let sc = 1;
  let ox = 0;
  let oy = 0;
  let al = clamp(exitProgress, 0, 1);

  if (style.anim === 'pop') {
    sc = 0.8 + 0.2 * e;
    al *= e;
  } else if (style.anim === 'fade') {
    al *= e;
  } else if (style.anim === 'bounce') {
    const p = clamp(enterProgress, 0, 1);
    sc = p < 0.6 ? 0.65 + 0.5 * (p / 0.6) : 1.15 - 0.15 * ((p - 0.6) / 0.4);
    al *= e;
  } else if (style.anim === 'fadeUp' || style.anim === 'slideUp') {
    al *= e;
    oy = (1 - e) * fs * 0.85;
  } else if (style.anim === 'slide') {
    al *= e;
    ox = -(1 - e) * W * 0.14;
  } else if (style.anim === 'zoomOut') {
    sc = 1.35 - 0.35 * e;
    al *= e;
  } else if (style.anim === 'glitch') {
    const p = clamp(enterProgress, 0, 1);
    ox = (1 - p) * Math.sin(p * 42) * fs * 0.25;
    al *= clamp(p * 3, 0, 1);
  }

  if (style.exitAnim === 'slideDown' && exitProgress < 1) {
    oy += (1 - exitProgress) * fs * 0.8;
  }

  ctx.translate(xc + ox, yc + oy);
  if (style.rotation) {
    ctx.rotate((style.rotation * Math.PI) / 180);
  }
  ctx.scale(sc, sc);
  ctx.globalAlpha *= al;

  const sp = ctx.measureText(' ').width;
  let mw = 0;
  lines.forEach((l) => {
    mw = Math.max(mw, ctx.measureText(l.join(' ')).width);
  });

  const pad = fs * 0.52;
  if (style.bgEnabled || T.bg) {
    ctx.fillStyle = T.bg === 'yt' ? style.c2 : style.bgColor || 'rgba(0,0,0,0.62)';
    roundRectPath(
      ctx,
      -mw / 2 - pad,
      -th / 2 - pad * 0.38,
      mw + pad * 2,
      th + pad * 0.76,
      T.bg === 'pill' ? fs : fs * 0.28
    );
    ctx.fill();
    if (T.bg === 'pill') {
      ctx.strokeStyle = style.c2;
      ctx.lineWidth = fs * 0.08;
      ctx.stroke();
    }
    if (T.bg === 'bar') {
      ctx.fillStyle = style.c2;
      ctx.fillRect(-mw / 2 - pad, -th / 2 - pad * 0.38, fs * 0.2, th + pad * 0.76);
    }
  }

  if (T.ul) {
    ctx.fillStyle = style.c3;
    ctx.fillRect(-mw * 0.25, th / 2 + fs * 0.28, mw * 0.5, Math.max(2, fs * 0.04));
  }

  const gradPair = style.gradColors || T.grad;
  const useGlitch = Boolean(style.glitch || T.glitch || style.anim === 'glitch');

  const nW = words.length;
  const activeWordIdx =
    typeof activeWordIdxOverride === 'number' && activeWordIdxOverride >= 0
      ? Math.min(nW - 1, activeWordIdxOverride)
      : karaokeProgress >= 0
      ? Math.min(nW - 1, Math.floor(karaokeProgress * nW))
      : -1;
  let k = 0;

  lines.forEach((line, li) => {
    const y = -th / 2 + lh / 2 + li * lh;
    const paint = (
      s: string,
      x: number,
      col: string,
      align: CanvasTextAlign
    ) => {
      ctx.textAlign = align;
      if (useGlitch) {
        const shift = Math.max(1.5, fs * 0.055);
        ctx.save();
        ctx.globalAlpha *= 0.85;
        ctx.fillStyle = style.c2 || '#00e5ff';
        ctx.fillText(s, x - shift, y - 0.5);
        ctx.fillStyle = style.c3 || '#ff2bd6';
        ctx.fillText(s, x + shift, y + 0.5);
        ctx.restore();
      }
      if (T.d3) {
        ctx.fillStyle = style.c2;
        for (let i = 7; i > 0; i--) {
          ctx.fillText(s, x + i * fs * 0.025, y + i * fs * 0.025);
        }
      }
      if (T.glow || style.shadowBlur > 0) {
        ctx.shadowColor = T.glow ? style.c2 : 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = T.glow ? fs * 0.65 : style.shadowBlur;
      }
      if (T.st || style.outlineWidth > 0) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = fs * (style.outlineWidth || T.sw || 0.2);
        ctx.strokeStyle = style.c2;
        ctx.strokeText(s, x, y);
      }
      if (gradPair && col === style.c1) {
        const g = ctx.createLinearGradient(0, y - fs * 0.55, 0, y + fs * 0.55);
        g.addColorStop(0, gradPair[0]);
        g.addColorStop(1, gradPair[1]);
        ctx.fillStyle = g;
      } else if (T.gold && col === style.c1) {
        const g = ctx.createLinearGradient(0, y - fs / 2, 0, y + fs / 2);
        g.addColorStop(0, style.c3);
        g.addColorStop(0.5, style.c1);
        g.addColorStop(1, style.c2);
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = col;
      }
      ctx.fillText(s, x, y);
      ctx.shadowBlur = 0;
    };

    if (activeWordIdx < 0) {
      const lineX =
        alignMode === 'left' ? -mw / 2 : alignMode === 'right' ? mw / 2 : 0;
      paint(line.join(' '), lineX, style.c1, alignMode);
    } else {
      const ws = line.map((w) => ctx.measureText(w).width);
      const tot = ws.reduce((a, b) => a + b, 0) + sp * (line.length - 1);
      let x: number;
      if (rtl) {
        x =
          alignMode === 'left'
            ? -mw / 2 + tot
            : alignMode === 'right'
            ? mw / 2
            : tot / 2;
      } else {
        x =
          alignMode === 'left'
            ? -mw / 2
            : alignMode === 'right'
            ? mw / 2 - tot
            : -tot / 2;
      }
      line.forEach((w, j) => {
        const isCurrent = k + j === activeWordIdx;
        paint(w, x, isCurrent ? style.c3 : style.c1, rtl ? 'right' : 'left');
        x += rtl ? -(ws[j] + sp) : ws[j] + sp;
      });
    }
    k += line.length;
  });

  ctx.restore();
}

function applyPostEffects(
  ctx: CanvasRenderingContext2D,
  clip: VisualClip,
  loc: number,
  settings: ProjectSettings,
  isCutWindow: number
): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;

  // Merge active per-clip effects + global settings
  const hasEffect = (id: string) =>
    clip.effects.find((e) => e.enabled && e.id === id);

  const glowEf = hasEffect('glow');
  if (glowEf || settings.globalEffects.glow) {
    const str = glowEf ? glowEf.strength / 100 : settings.effectStrength / 100;
    ctx.save();
    ctx.filter = `blur(${Math.round(W * 0.012)}px)`;
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.45 * str;
    ctx.drawImage(ctx.canvas, 0, 0);
    ctx.restore();
  }

  const lightLeakEf = hasEffect('lightLeak');
  if (lightLeakEf) {
    const dur = lightLeakEf.duration > 0 ? lightLeakEf.duration : 1.0;
    const prog = clamp(1 - loc / dur, 0, 1);
    if (prog > 0) {
      const cx = W * (0.15 + 0.7 * (1 - prog));
      const g = ctx.createRadialGradient(cx, H * 0.35, 0, cx, H * 0.35, W * 0.7);
      g.addColorStop(0, `rgba(255,160,55,${0.75 * (lightLeakEf.strength / 100) * prog})`);
      g.addColorStop(1, 'rgba(255,60,20,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  const rgbEf = hasEffect('rgbSplit');
  const chromaEf = hasEffect('chromaticAberration');
  if (rgbEf || chromaEf || (isCutWindow > 0 && settings.globalEffects.rgb)) {
    const activeEf = rgbEf || chromaEf;
    const dur = activeEf ? (activeEf.duration > 0 ? activeEf.duration : clip.dur) : settings.effectDur;
    const k = activeEf ? clamp(1 - loc / dur, 0, 1) : isCutWindow;
    const str = activeEf ? activeEf.strength / 100 : settings.effectStrength / 100;
    if (k > 0.02) {
      rgbSplit(ctx, 1 + W * (chromaEf && !rgbEf ? 0.008 : 0.012) * str * k * 2);
    }
  }

  const vhsEf = hasEffect('vhs');
  if (vhsEf) {
    const str = vhsEf.strength / 100;
    ctx.save();
    ctx.fillStyle = `rgba(0,0,0,${(0.22 * str).toFixed(2)})`;
    for (let y = 0; y < H; y += 5) {
      ctx.fillRect(0, y, W, 2);
    }
    const barY = ((loc * 0.45) % 1) * H;
    ctx.fillStyle = `rgba(255,255,255,${(0.14 * str).toFixed(2)})`;
    ctx.fillRect(0, barY, W, Math.max(4, H * 0.018));
    ctx.restore();
  }

  const streaksEf = hasEffect('lightStreaks');
  if (streaksEf) {
    const str = streaksEf.strength / 100;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let s = 0; s < 4; s++) {
      const sy = H * (0.25 + s * 0.16);
      const sx = ((loc * (0.6 + s * 0.2) + s * 0.25) % 1.3 - 0.15) * W;
      const g = ctx.createLinearGradient(sx - W * 0.25, sy, sx + W * 0.25, sy - H * 0.04);
      g.addColorStop(0, 'rgba(255, 45, 45, 0)');
      g.addColorStop(0.5, s % 2 === 0 ? `rgba(255, 80, 40, ${(0.55 * str).toFixed(2)})` : `rgba(80, 210, 255, ${(0.45 * str).toFixed(2)})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx - W * 0.25, sy - 4, W * 0.5, 8);
    }
    ctx.restore();
  }

  const fireEf = hasEffect('fireOverlay');
  if (fireEf) {
    const str = fireEf.strength / 100;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const fg = ctx.createLinearGradient(0, H, 0, H * 0.45);
    fg.addColorStop(0, `rgba(255, 90, 15, ${(0.55 * str).toFixed(2)})`);
    fg.addColorStop(0.45, `rgba(255, 165, 30, ${(0.25 * str).toFixed(2)})`);
    fg.addColorStop(1, 'rgba(255, 60, 0, 0)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, H * 0.45, W, H * 0.55);
    for (let eIdx = 0; eIdx < 16; eIdx++) {
      const seed = (eIdx * 137.5) % 100;
      const px = ((seed * 1.3 + Math.sin(loc * 3 + eIdx) * 8) % 100) * 0.01 * W;
      const py = H - (((loc * 0.55 + eIdx * 0.17) % 1) * H * 0.52);
      const r = Math.max(2, W * 0.004 * (0.6 + (eIdx % 3) * 0.4));
      ctx.fillStyle = `rgba(255, 200, 80, ${(0.75 * str).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const smokeEf = hasEffect('smokeOverlay');
  if (smokeEf) {
    const str = smokeEf.strength / 100;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let si = 0; si < 5; si++) {
      const sx = W * (0.1 + ((si * 0.22 + loc * 0.08) % 0.9));
      const sy = H * (0.88 - Math.sin(loc * 0.9 + si) * 0.06);
      const rad = W * (0.2 + si * 0.03);
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
      sg.addColorStop(0, `rgba(215, 225, 235, ${(0.34 * str).toFixed(2)})`);
      sg.addColorStop(1, 'rgba(200, 210, 220, 0)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, H * 0.45, W, H * 0.55);
    }
    ctx.restore();
  }

  const glitchEf = hasEffect('glitch');
  if (glitchEf || (isCutWindow > 0 && settings.globalEffects.glitch)) {
    const dur = glitchEf ? (glitchEf.duration > 0 ? glitchEf.duration : clip.dur) : settings.effectDur;
    const k = glitchEf ? clamp(1 - loc / dur, 0, 1) : isCutWindow;
    const str = glitchEf ? glitchEf.strength / 100 : settings.effectStrength / 100;
    if (k > 0.02) glitchStrips(ctx, str * k * 1.4);
  }

  const vintageEf = hasEffect('vintageRetro');
  if (vintageEf) {
    const str = vintageEf.strength / 100;
    ctx.save();
    ctx.fillStyle = `rgba(120, 75, 30, ${0.22 * str})`;
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  const grainEf = hasEffect('filmGrain');
  if (grainEf || settings.globalEffects.grain) {
    const str = grainEf ? grainEf.strength / 100 : settings.effectStrength / 100;
    if (!grainPattern) {
      grainPattern = ctx.createPattern(ensureGrainCanvas(), 'repeat');
    }
    if (grainPattern) {
      ctx.save();
      ctx.translate(-Math.random() * 256, -Math.random() * 256);
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.3 * str;
      ctx.fillStyle = grainPattern;
      ctx.fillRect(0, 0, W + 256, H + 256);
      ctx.restore();
    }
  }

  const flashEf = hasEffect('flash');
  if (flashEf || (isCutWindow > 0 && settings.globalEffects.flash)) {
    const dur = flashEf ? (flashEf.duration > 0 ? flashEf.duration : 0.35) : settings.effectDur;
    const k = flashEf ? clamp(1 - loc / dur, 0, 1) : isCutWindow;
    const str = flashEf ? flashEf.strength / 100 : settings.effectStrength / 100;
    if (k > 0.02) {
      ctx.save();
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = clamp(0.85 * str * k, 0, 1);
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  const vigEf = hasEffect('vignette');
  const manualVig = clamp(
    ((clip.vignette || 0) + (settings.masterColor?.vignette || 0)) / 100,
    0,
    1.25
  );
  if (vigEf || settings.globalEffects.vignette || manualVig > 0.01) {
    const str = Math.max(
      vigEf ? vigEf.strength / 100 : settings.globalEffects.vignette ? 1 : 0,
      manualVig
    );
    const g = ctx.createRadialGradient(
      W / 2,
      H / 2,
      Math.min(W, H) * 0.35,
      W / 2,
      H / 2,
      Math.max(W, H) * 0.75
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${clamp(0.62 * str, 0, 0.92)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawCarSpecCard(
  ctx: CanvasRenderingContext2D,
  spec: CarSpecConfig,
  style: TextStyleConfig,
  enterP: number,
  exitP: number
): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const e = easeInOut(enterP);
  const slideX = -(1 - e) * W * 0.14;
  const sizeScale = clamp((style.size || 0.055) / 0.055, 0.55, 2.1);
  const boxW = Math.min(W * 0.86, Math.max(220, Math.round(W * 0.44 * sizeScale)));
  const boxH = Math.max(66, Math.round(Math.min(W, H) * 0.14 * sizeScale));
  const cx = clamp(W * (style.x ?? 0.28), W * 0.04, W * 0.96) + slideX;
  const cy = clamp(H * (style.y ?? 0.76), H * 0.04, H * 0.96);
  const x = -boxW / 2;
  const y = -boxH / 2;
  const accent = spec.accentColor || '#ff4d2e';

  ctx.save();
  ctx.globalAlpha *= clamp(e * exitP, 0, 1);
  ctx.translate(cx, cy);
  if (style.rotation) {
    ctx.rotate((style.rotation * Math.PI) / 180);
  }

  ctx.fillStyle =
    spec.cardStyle === 'luxury'
      ? 'rgba(15, 13, 10, 0.88)'
      : spec.cardStyle === 'neon'
      ? 'rgba(8, 16, 28, 0.88)'
      : 'rgba(11, 14, 20, 0.88)';
  roundRectPath(ctx, x, y, boxW, boxH, 10);
  ctx.fill();

  ctx.fillStyle = accent;
  roundRectPath(ctx, x, y, Math.max(5, boxW * 0.015), boxH, 3);
  ctx.fill();

  ctx.strokeStyle = spec.cardStyle === 'neon' ? accent : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, x, y, boxW, boxH, 10);
  ctx.stroke();

  const titleFs = Math.max(13, Math.round(boxH * 0.24));
  ctx.font = `800 ${titleFs}px "Plus Jakarta Sans", Inter, sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(spec.carName.toUpperCase(), x + 16, y + boxH * 0.14, boxW - 32);

  const stats = [
    { k: 'POWER', v: spec.horsepower || '—' },
    { k: '0-100', v: spec.zeroToHundred || '—' },
    { k: 'TOP SPEED', v: spec.topSpeed || '—' },
  ];
  const colW = (boxW - 28) / 3;
  stats.forEach((st, idx) => {
    const sx = x + 16 + idx * colW;
    const sy = y + boxH * 0.5;
    ctx.font = `700 ${Math.max(8, Math.round(boxH * 0.12))}px Inter, sans-serif`;
    ctx.fillStyle = accent;
    ctx.fillText(st.k, sx, sy);
    ctx.font = `800 ${Math.max(11, Math.round(boxH * 0.21))}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(st.v, sx, sy + boxH * 0.16, colW - 8);
  });

  ctx.restore();
}

function drawSpeedometerOverlay(
  ctx: CanvasRenderingContext2D,
  cfg: SpeedometerConfig,
  style: TextStyleConfig,
  prog: number,
  enterP: number,
  exitP: number
): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const revEase = easeInOut(clamp(prog * 1.15, 0, 1));
  const curSpeed = Math.round(cfg.targetSpeed * revEase);
  const speedRatio = clamp(curSpeed / Math.max(1, cfg.maxSpeed), 0, 1);
  const cx = clamp(W * (style.x ?? 0.82), W * 0.04, W * 0.96);
  const cy = clamp(H * (style.y ?? 0.74), H * 0.04, H * 0.96);
  const rad = Math.max(38, Math.round(Math.min(W, H) * (style.size ? style.size * 1.45 : 0.12)));
  const accent = cfg.accentColor || '#ff4d2e';

  ctx.save();
  ctx.globalAlpha *= clamp(enterP * exitP, 0, 1);
  if (style.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate((style.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  if (cfg.dialStyle === 'digital') {
    const bw = rad * 2.3;
    const bh = rad * 1.35;
    ctx.fillStyle = 'rgba(10, 13, 19, 0.86)';
    roundRectPath(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 12);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = `900 ${Math.round(rad * 0.65)}px "Plus Jakarta Sans", monospace`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(curSpeed), cx, cy - bh * 0.12);

    ctx.font = `700 ${Math.max(9, Math.round(rad * 0.2))}px Inter, sans-serif`;
    ctx.fillStyle = accent;
    ctx.fillText(cfg.unit, cx, cy + bh * 0.16);

    const barW = bw * 0.82;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(ctx, cx - barW / 2, cy + bh * 0.32, barW, 6, 3);
    ctx.fill();
    ctx.fillStyle = accent;
    roundRectPath(ctx, cx - barW / 2, cy + bh * 0.32, barW * speedRatio, 6, 3);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(10, 13, 19, 0.84)';
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    const startAngle = Math.PI * 0.75;
    const sweep = Math.PI * 1.5;
    ctx.lineWidth = Math.max(5, rad * 0.11);
    ctx.lineCap = 'round';

    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.8, startAngle, startAngle + sweep);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.8, startAngle, startAngle + sweep * speedRatio);
    ctx.stroke();

    // Redline tick zone
    ctx.strokeStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.8, startAngle + sweep * 0.82, startAngle + sweep);
    ctx.stroke();

    ctx.font = `900 ${Math.round(rad * 0.48)}px "Plus Jakarta Sans", monospace`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(curSpeed), cx, cy - rad * 0.04);

    ctx.font = `700 ${Math.max(8, Math.round(rad * 0.17))}px Inter, sans-serif`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`${cfg.unit} · ${Math.round(cfg.maxRpm * speedRatio)} RPM`, cx, cy + rad * 0.32);
  }

  ctx.restore();
}

function drawIntroOutroOverlay(
  ctx: CanvasRenderingContext2D,
  block: IntroOutroBlockConfig,
  locSec: number,
  W: number,
  H: number
): void {
  if (!block.enabled || block.template === 'none') return;
  const dur = Math.max(0.8, block.dur);
  const enter = clamp(locSec / 0.45, 0, 1);
  const exit = clamp((dur - locSec) / 0.35, 0, 1);
  const alpha = enter * exit;
  if (alpha <= 0.01) return;

  const e = easeInOut(enter);
  const accent = block.accentColor || '#ff4d2e';

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = block.bgColor || '#0b0c10';
  ctx.fillRect(0, 0, W, H);

  // Accent sweep bar
  const barW = W * 0.38 * e;
  ctx.fillStyle = accent;
  ctx.fillRect(W / 2 - barW / 2, H * 0.52, barW, Math.max(3, H * 0.006));

  const logoImg = getCachedLogoImage(block.logoDataUrl);
  if (logoImg) {
    const maxLogo = Math.min(W, H) * 0.2;
    const ratio = logoImg.naturalWidth / Math.max(1, logoImg.naturalHeight);
    const lw = ratio >= 1 ? maxLogo : maxLogo * ratio;
    const lh = ratio >= 1 ? maxLogo / ratio : maxLogo;
    ctx.save();
    ctx.translate(W / 2, H * 0.33);
    ctx.scale(0.75 + 0.25 * e, 0.75 + 0.25 * e);
    ctx.drawImage(logoImg, -lw / 2, -lh / 2, lw, lh);
    ctx.restore();
  }

  const titleFs = Math.round(Math.min(W, H) * 0.075);
  ctx.font = `900 ${titleFs}px "Plus Jakarta Sans", Inter, sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const titleY = logoImg ? H * 0.46 : H * 0.44;
  ctx.fillText(block.title || 'APEX AUTO', W / 2, titleY + (1 - e) * 18);

  if (block.subtitle.trim()) {
    ctx.font = `700 ${Math.round(titleFs * 0.38)}px Inter, sans-serif`;
    ctx.fillStyle = accent;
    ctx.fillText(block.subtitle, W / 2, H * 0.58 + (1 - e) * 14);
  }

  if (block.template === 'subscribeOutro') {
    const bw = Math.min(W * 0.42, titleFs * 4.2);
    const bh = titleFs * 0.95;
    const bx = W / 2 - bw / 2;
    const by = H * 0.68;
    ctx.fillStyle = accent;
    roundRectPath(ctx, bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.font = `800 ${Math.round(titleFs * 0.36)}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('▶  SUBSCRIBE & LIKE', W / 2, by + bh / 2);
  }

  ctx.restore();
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  t: number,
  v1Timeline: ComputedTimelineClip[],
  v2Overlays: VisualClip[],
  textOverlays: TextOverlayItem[],
  captions: CaptionItem[],
  settings: ProjectSettings
): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  if (!v1Timeline.length && !v2Overlays.length) return;

  const D = v1Timeline.length ? v1Timeline[v1Timeline.length - 1].b : 0;

  if (v1Timeline.length) {
    let i = v1Timeline.findIndex((x) => t >= x.a && t < x.b);
    if (i < 0) i = v1Timeline.length - 1;
    const x = v1Timeline[i];
    const loc = Math.max(0, t - x.a);
    const I = settings.effectStrength / 100;
    const cutWindow = i > 0 ? clamp(1 - loc / Math.max(0.05, settings.effectDur), 0, 1) : 0;
    const fd =
      x.tr === 'cut'
        ? 0.001
        : Math.min(x.clip.trDur || settings.transitionDur, x.d / 3);
    const trProgress = i > 0 ? clamp(loc / fd, 0, 1) : 1;

    const shakeEf = x.clip.effects.find((e) => e.enabled && e.id === 'cameraShake');
    const shakeK = shakeEf
      ? clamp(1 - loc / Math.max(0.05, shakeEf.duration || x.d), 0, 1) *
        (shakeEf.strength / 100)
      : settings.globalEffects.shake && cutWindow > 0
      ? cutWindow * I
      : 0;

    ctx.save();
    if (shakeK > 0.01) {
      const amp = W * 0.03 * shakeK;
      ctx.translate(
        W / 2 + (Math.random() - 0.5) * amp,
        H / 2 + (Math.random() - 0.5) * amp
      );
      ctx.scale(1.06, 1.06);
      ctx.translate(-W / 2, -H / 2);
    }

    renderTransition(
      ctx,
      x.tr,
      trProgress,
      i > 0
        ? () =>
            drawVisualSource(
              ctx,
              v1Timeline[i - 1].clip,
              1,
              v1Timeline[i - 1].fx,
              settings,
              0,
              false
            )
        : null,
      (extraBlur = 0) =>
        drawVisualSource(
          ctx,
          x.clip,
          loc / Math.max(0.05, x.d),
          x.fx,
          settings,
          extraBlur,
          false
        )
    );
    ctx.restore();
    ctx.globalAlpha = 1;

    applyPostEffects(ctx, x.clip, loc, settings, cutWindow);
  }

  // Render V2 Overlay / Picture-in-Picture clips
  for (const ov of v2Overlays) {
    if (t >= ov.startTime && t <= ov.startTime + ov.dur) {
      const p = (t - ov.startTime) / Math.max(0.05, ov.dur);
      drawVisualSource(ctx, ov, p, ov.fx === 'auto' ? 'slowIn' : ov.fx, settings, 0, true);
    }
  }

  // Letterbox cinematic bars
  if (settings.globalEffects.bars) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H * 0.1);
    ctx.fillRect(0, H * 0.9, W, H * 0.1);
  }

  // Opening title, ending text, and active clip label
  const fadeWin = (a: number, b: number, tt: number) =>
    clamp(Math.min((tt - a) / 0.25, (b - tt) / 0.35), 0, 1);

  const cn = settings.openingTitle.trim();
  const ot = settings.endingText.trim();
  const inIntro = Boolean(cn && t < 2.8);
  if (inIntro) {
    ctx.save();
    ctx.globalAlpha = fadeWin(0, 2.8, t);
    drawStyledText(
      ctx,
      cn,
      { ...settings.titleStyle, size: settings.titleStyle.size * 1.45, y: 0.45 },
      t / 0.6,
      -1
    );
    ctx.restore();
  }

  if (ot && D > 5.2 && t > D - 2.8) {
    const a = D - 2.8;
    ctx.save();
    ctx.globalAlpha = fadeWin(a, D, t);
    drawStyledText(
      ctx,
      ot,
      { ...settings.titleStyle, size: settings.titleStyle.size * 1.25, y: 0.5 },
      (t - a) / 0.6,
      -1
    );
    ctx.restore();
  }

  if (v1Timeline.length && !inIntro) {
    let i = v1Timeline.findIndex((x) => t >= x.a && t < x.b);
    if (i < 0) i = v1Timeline.length - 1;
    const x = v1Timeline[i];
    const loc = t - x.a;
    if (x.clip.txt && loc < 3.2) {
      ctx.save();
      ctx.globalAlpha = fadeWin(0, 3.2, loc);
      drawStyledText(
        ctx,
        x.clip.txt,
        { ...settings.titleStyle, size: settings.titleStyle.size * 0.85 },
        loc / 0.5,
        -1
      );
      ctx.restore();
    }
  }

  // Standalone Text, Sticker, Car Spec & Speedometer Track Overlays (T1)
  for (const item of textOverlays) {
    const hasContent =
      Boolean(item.text.trim()) ||
      item.kind === 'sticker' ||
      item.kind === 'carspec' ||
      item.kind === 'speedometer';
    if (t >= item.start && t <= item.end && hasContent) {
      const itemDur = Math.max(0.2, item.end - item.start);
      const locItem = t - item.start;
      const enterP = clamp(locItem / 0.45, 0, 1);
      const exitP =
        item.style.exitAnim === 'none'
          ? 1
          : clamp((item.end - t) / 0.35, 0, 1);
      const animOvr = computeClipAnimTransform(item.clipAnim, locItem, itemDur, W, H);

      ctx.save();
      if (item.clipAnim) {
        ctx.globalAlpha *= animOvr.opacity;
        if (animOvr.blurPx > 0.2) ctx.filter = `blur(${animOvr.blurPx.toFixed(1)}px)`;
        const anchorX = W * (item.style.x ?? 0.5);
        const anchorY = H * (item.style.y ?? 0.5);
        ctx.translate(anchorX + animOvr.offsetX, anchorY + animOvr.offsetY);
        if (animOvr.rotDeg) ctx.rotate((animOvr.rotDeg * Math.PI) / 180);
        ctx.scale(animOvr.scaleX, animOvr.scaleY);
        ctx.translate(-anchorX, -anchorY);
      }

      if (item.kind === 'carspec' && item.carSpec) {
        drawCarSpecCard(ctx, item.carSpec, item.style, enterP, exitP);
      } else if (item.kind === 'speedometer' && item.speedometer) {
        drawSpeedometerOverlay(
          ctx,
          item.speedometer,
          item.style,
          locItem / itemDur,
          enterP,
          exitP
        );
      } else if (item.kind === 'sticker') {
        const def = STICKERS_LIBRARY.find((s) => s.id === item.stickerId);
        const label = item.text.trim() || def?.badge || '4K';
        const accent = def?.accent || item.style.c1 || '#ff9340';
        const bg = def?.bg || 'rgba(11,14,19,0.88)';
        const fs = Math.round(Math.min(W, H) * (item.style.size || 0.065));
        const e = easeInOut(enterP);
        const cx = clamp(W * (item.style.x ?? 0.5), W * 0.04, W * 0.96);
        const cy = clamp(H * (item.style.y ?? 0.2), H * 0.04, H * 0.96);
        const stickerImg = def?.imageSrc ? getCachedLogoImage(def.imageSrc) : null;
        ctx.save();
        ctx.translate(cx, cy);
        if (item.style.rotation) {
          ctx.rotate((item.style.rotation * Math.PI) / 180);
        }
        ctx.scale(0.75 + 0.25 * e, 0.75 + 0.25 * e);
        ctx.globalAlpha *= e * exitP;
        if (stickerImg && stickerImg.complete && stickerImg.naturalWidth > 0) {
          const side = Math.max(32, Math.round(fs * 2.2));
          const crop = Math.min(stickerImg.naturalWidth, stickerImg.naturalHeight) * 0.58;
          const sx = (stickerImg.naturalWidth - crop) / 2;
          const sy = (stickerImg.naturalHeight - crop) / 2;
          ctx.save();
          roundRectPath(ctx, -side / 2, -side / 2, side, side, side * 0.24);
          ctx.clip();
          ctx.drawImage(stickerImg, sx, sy, crop, crop, -side / 2, -side / 2, side, side);
          ctx.restore();
          roundRectPath(ctx, -side / 2, -side / 2, side, side, side * 0.24);
          ctx.lineWidth = Math.max(1.5, side * 0.025);
          ctx.strokeStyle = 'rgba(255,255,255,0.4)';
          ctx.stroke();
        } else {
          ctx.font = `800 ${fs}px "Plus Jakarta Sans", Inter, sans-serif`;
          const metrics = ctx.measureText(label);
          const bw = metrics.width + fs * 1.1;
          const bh = fs * 1.65;
          ctx.fillStyle = bg;
          roundRectPath(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
          ctx.fill();
          ctx.lineWidth = Math.max(2, fs * 0.09);
          ctx.strokeStyle = accent;
          ctx.stroke();
          ctx.fillStyle = def?.id === 'live' ? '#111827' : '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, 0, 1);
        }
        ctx.restore();
      } else {
        drawStyledText(ctx, item.text, item.style, enterP, -1, exitP);
      }
      ctx.restore();
      ctx.filter = 'none';
    }
  }

  // Intro / Outro Templates Overlay
  const introCfg = settings.introOutro?.intro;
  if (introCfg?.enabled && t <= introCfg.dur) {
    drawIntroOutroOverlay(ctx, introCfg, t, W, H);
  }
  const outroCfg = settings.introOutro?.outro;
  if (outroCfg?.enabled && D > outroCfg.dur && t >= D - outroCfg.dur) {
    drawIntroOutroOverlay(ctx, outroCfg, t - (D - outroCfg.dur), W, H);
  }

  // Watermark
  const wm = settings.watermark.trim();
  if (wm) {
    ctx.save();
    ctx.font = `700 ${Math.round(Math.min(W, H) * 0.032)}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.globalAlpha = 0.75;
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#fff';
    ctx.fillText(
      wm,
      W * 0.97,
      H * 0.03 + (settings.globalEffects.bars ? H * 0.1 : 0)
    );
    ctx.restore();
  }

  // Captions Track (C1) with per-caption position/size/rotation/style/karaoke overrides
  const tc = t - (settings.captionOffset || 0);
  const activeCap = captions.find((c) => tc >= c.a && tc < c.b);
  if (activeCap && activeCap.text.trim()) {
    const capDur = Math.max(0.2, activeCap.b - activeCap.a);
    const useKaraoke = activeCap.karaoke ?? settings.karaoke;
    let wordIdx: number | undefined;
    if (useKaraoke && activeCap.words && activeCap.words.length > 0) {
      const exactIdx = activeCap.words.findIndex((w) => tc >= w.a && tc <= w.b);
      if (exactIdx >= 0) {
        wordIdx = exactIdx;
      } else {
        let lastStarted = 0;
        for (let wi = 0; wi < activeCap.words.length; wi++) {
          if (tc >= activeCap.words[wi].a) lastStarted = wi;
        }
        wordIdx = lastStarted;
      }
    }
    const effCapStyle: TextStyleConfig = {
      ...settings.captionStyle,
      ...(activeCap.style || {}),
      x: activeCap.x ?? activeCap.style?.x ?? settings.captionStyle.x,
      y: activeCap.y ?? activeCap.style?.y ?? settings.captionStyle.y,
      size: activeCap.size ?? activeCap.style?.size ?? settings.captionStyle.size,
      rotation: activeCap.rotation ?? activeCap.style?.rotation ?? settings.captionStyle.rotation,
    };
    const exitP =
      effCapStyle.exitAnim === 'none'
        ? 1
        : clamp((activeCap.b - tc) / 0.18, 0, 1);
    drawStyledText(
      ctx,
      activeCap.text,
      effCapStyle,
      (tc - activeCap.a) / 0.2,
      useKaraoke ? (tc - activeCap.a) / capDur : -1,
      exitP,
      wordIdx
    );
  }
}

export interface PreviewOverlayBox {
  id: string;
  targetType: 'caption' | 'text';
  kind: 'caption' | 'text' | 'sticker' | 'carspec' | 'speedometer';
  label: string;
  cx: number; // normalized 0..1
  cy: number; // normalized 0..1
  w: number; // normalized width 0..1
  h: number; // normalized height 0..1
  size: number; // current normalized font/overlay size
  rotation: number; // degrees
  isRtl: boolean;
}

let tmpMeasure: ReturnType<typeof mkTmp> | null = null;

/**
 * Computes exact normalized [0..1] interactive bounding boxes matching
 * renderFrame() typography and transforms for direct preview editing.
 */
export function getActivePreviewOverlayBoxes(
  W: number,
  H: number,
  t: number,
  textOverlays: TextOverlayItem[],
  captions: CaptionItem[],
  settings: ProjectSettings
): PreviewOverlayBox[] {
  if (!W || !H) return [];
  if (!tmpMeasure) tmpMeasure = mkTmp();
  const ctx = tmpMeasure.x;
  const boxes: PreviewOverlayBox[] = [];

  const measureStyledBox = (
    rawText: string,
    style: TextStyleConfig
  ): { cx: number; cy: number; w: number; h: number; isRtl: boolean } => {
    const T = TEXT_STYLE_TEMPLATES[style.tplId] || TEXT_STYLE_TEMPLATES.yellow;
    const fs = Math.round(Math.min(W, H) * style.size);
    const text = T.up ? rawText.toUpperCase() : rawText;
    const isRtl = /[\u0590-\u08FF]/.test(text);

    ctx.save();
    ctx.font = `${T.w} ${fs}px "${style.font}", "Plus Jakarta Sans", Inter, "Noto Sans Arabic", "Noto Sans Devanagari", sans-serif`;
    try {
      (ctx as unknown as { letterSpacing: string }).letterSpacing = isRtl
        ? '0px'
        : `${(T.ls || 0) * fs}px`;
    } catch {
      // ignore
    }
    const words = text.split(/\s+/).filter(Boolean);
    const lines = words.length ? wrapWords(ctx, words, W * 0.86) : [['A']];
    const lh = fs * 1.38;
    const th = lines.length * lh;
    let mw = fs * 1.5;
    lines.forEach((l) => {
      mw = Math.max(mw, ctx.measureText(l.join(' ')).width);
    });
    ctx.restore();

    const pad = fs * 0.52;
    const xc = clamp(W * (style.x ?? 0.5), W * 0.04, W * 0.96);
    const yc = clamp(H * style.y, H * 0.04, H * 0.96);
    const boxW = Math.max(48, mw + pad * 2);
    const boxH = Math.max(28, th + pad * 0.76);
    return {
      cx: xc / W,
      cy: yc / H,
      w: boxW / W,
      h: boxH / H,
      isRtl,
    };
  };

  for (const item of textOverlays) {
    const hasContent =
      Boolean(item.text.trim()) ||
      item.kind === 'sticker' ||
      item.kind === 'carspec' ||
      item.kind === 'speedometer';
    if (t < item.start || t > item.end || !hasContent) continue;

    if (item.kind === 'carspec' && item.carSpec) {
      const sizeScale = clamp((item.style.size || 0.055) / 0.055, 0.55, 2.1);
      const boxW = Math.min(W * 0.86, Math.max(220, Math.round(W * 0.44 * sizeScale)));
      const boxH = Math.max(66, Math.round(Math.min(W, H) * 0.14 * sizeScale));
      const cx = clamp(W * (item.style.x ?? 0.28), W * 0.04, W * 0.96);
      const cy = clamp(H * (item.style.y ?? 0.76), H * 0.04, H * 0.96);
      boxes.push({
        id: item.id,
        targetType: 'text',
        kind: 'carspec',
        label: item.carSpec.carName,
        cx: cx / W,
        cy: cy / H,
        w: boxW / W,
        h: boxH / H,
        size: item.style.size || 0.055,
        rotation: item.style.rotation || 0,
        isRtl: false,
      });
    } else if (item.kind === 'speedometer' && item.speedometer) {
      const cx = clamp(W * (item.style.x ?? 0.82), W * 0.04, W * 0.96);
      const cy = clamp(H * (item.style.y ?? 0.74), H * 0.04, H * 0.96);
      const rad = Math.max(
        38,
        Math.round(Math.min(W, H) * (item.style.size ? item.style.size * 1.45 : 0.12))
      );
      const bw = item.speedometer.dialStyle === 'digital' ? rad * 2.3 : rad * 2;
      const bh = item.speedometer.dialStyle === 'digital' ? rad * 1.35 : rad * 2;
      boxes.push({
        id: item.id,
        targetType: 'text',
        kind: 'speedometer',
        label: `${item.speedometer.targetSpeed} ${item.speedometer.unit}`,
        cx: cx / W,
        cy: cy / H,
        w: bw / W,
        h: bh / H,
        size: item.style.size || 0.065,
        rotation: item.style.rotation || 0,
        isRtl: false,
      });
    } else if (item.kind === 'sticker') {
      const def = STICKERS_LIBRARY.find((s) => s.id === item.stickerId);
      const label = item.text.trim() || def?.badge || '4K';
      const fs = Math.round(Math.min(W, H) * (item.style.size || 0.065));
      let bw: number;
      let bh: number;
      if (def?.imageSrc) {
        const side = Math.max(32, Math.round(fs * 2.2));
        bw = side;
        bh = side;
      } else {
        ctx.save();
        ctx.font = `800 ${fs}px "Plus Jakarta Sans", Inter, sans-serif`;
        const mw = ctx.measureText(label).width;
        ctx.restore();
        bw = Math.max(36, mw + fs * 1.1);
        bh = Math.max(24, fs * 1.65);
      }
      const cx = clamp(W * (item.style.x ?? 0.5), W * 0.04, W * 0.96);
      const cy = clamp(H * (item.style.y ?? 0.2), H * 0.04, H * 0.96);
      boxes.push({
        id: item.id,
        targetType: 'text',
        kind: 'sticker',
        label,
        cx: cx / W,
        cy: cy / H,
        w: bw / W,
        h: bh / H,
        size: item.style.size || 0.065,
        rotation: item.style.rotation || 0,
        isRtl: false,
      });
    } else {
      const b = measureStyledBox(item.text, item.style);
      boxes.push({
        id: item.id,
        targetType: 'text',
        kind: 'text',
        label: item.text,
        cx: b.cx,
        cy: b.cy,
        w: b.w,
        h: b.h,
        size: item.style.size,
        rotation: item.style.rotation || 0,
        isRtl: b.isRtl,
      });
    }
  }

  const tc = t - (settings.captionOffset || 0);
  const activeCap = captions.find((c) => tc >= c.a && tc < c.b);
  if (activeCap && activeCap.text.trim()) {
    const effCapStyle: TextStyleConfig = {
      ...settings.captionStyle,
      ...(activeCap.style || {}),
      x: activeCap.x ?? activeCap.style?.x ?? settings.captionStyle.x,
      y: activeCap.y ?? activeCap.style?.y ?? settings.captionStyle.y,
      size: activeCap.size ?? activeCap.style?.size ?? settings.captionStyle.size,
      rotation: activeCap.rotation ?? activeCap.style?.rotation ?? settings.captionStyle.rotation,
    };
    const b = measureStyledBox(activeCap.text, effCapStyle);
    boxes.push({
      id: activeCap.id,
      targetType: 'caption',
      kind: 'caption',
      label: activeCap.text,
      cx: b.cx,
      cy: b.cy,
      w: b.w,
      h: b.h,
      size: effCapStyle.size,
      rotation: effCapStyle.rotation || 0,
      isRtl: b.isRtl,
    });
  }

  return boxes;
}
