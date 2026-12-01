import type { AudioClip, VisualClip } from '../types/editor';
import { mediaRegistry, seekVideoElement } from './mediaRegistry';
import { clamp } from './timelineMath';

/**
 * Analyzes an AudioBuffer for musical beat / transient peaks inside a timeline clip window
 * using sliding short-time RMS energy flux onset detection.
 */
export function detectBeatsFromAudioBuffer(
  buffer: AudioBuffer,
  clipStartOffset: number,
  clipInPoint: number,
  clipDur: number,
  sensitivity = 0.55 // 0..1 higher = more beats
): number[] {
  const sr = buffer.sampleRate;
  const data = buffer.getChannelData(0);
  const startSample = Math.max(0, Math.floor(clipInPoint * sr));
  const endSample = Math.min(data.length, Math.floor((clipInPoint + clipDur) * sr));
  if (endSample - startSample < sr * 0.3) return [];

  const hopSamples = Math.max(128, Math.floor(sr * 0.025)); // 25ms windows
  const energies: number[] = [];
  for (let s = startSample; s + hopSamples <= endSample; s += hopSamples) {
    let sumSq = 0;
    for (let i = 0; i < hopSamples; i += 2) {
      const v = data[s + i];
      sumSq += v * v;
    }
    energies.push(Math.sqrt(sumSq / (hopSamples / 2)));
  }

  if (energies.length < 6) return [];

  const beats: number[] = [];
  const winRadius = 10; // +-250ms local energy average
  const minBeatGapSec = 0.32;
  const ratioThresh = 1.68 - clamp(sensitivity, 0.1, 0.95) * 0.55; // ~1.15..1.62
  let lastBeat = -1;

  for (let i = 2; i < energies.length - 1; i++) {
    const a = Math.max(0, i - winRadius);
    const b = Math.min(energies.length - 1, i + winRadius);
    let avg = 0;
    for (let k = a; k <= b; k++) avg += energies[k];
    avg /= b - a + 1;

    const e = energies[i];
    const flux = e - energies[i - 1];
    const isPeak = e >= energies[i - 1] && e >= energies[i + 1];
    if (isPeak && e > 0.04 && e > avg * ratioThresh && flux > avg * 0.14) {
      const t = Number((clipStartOffset + i * 0.025).toFixed(2));
      if (lastBeat < 0 || t - lastBeat >= minBeatGapSec) {
        beats.push(t);
        lastBeat = t;
      }
    }
  }

  return beats;
}

/**
 * Splits an AudioClip into non-silent speech/sound segments (Remove Silence).
 * Preserves timeline order and trims dead air shorter than thresholdRms.
 */
export function buildSilenceRemovedAudioClips(
  clip: AudioClip,
  buffer: AudioBuffer,
  minSilenceSec = 0.45,
  thresholdRms = 0.014
): AudioClip[] {
  const sr = buffer.sampleRate;
  const data = buffer.getChannelData(0);
  const frameSec = 0.05;
  const frameSamples = Math.max(128, Math.floor(sr * frameSec));
  const clipStartSample = Math.max(0, Math.floor(clip.inPoint * sr));
  const clipEndSample = Math.min(
    data.length,
    Math.floor((clip.inPoint + clip.dur) * sr)
  );

  const activeFlags: boolean[] = [];
  for (let s = clipStartSample; s + frameSamples <= clipEndSample; s += frameSamples) {
    let sumSq = 0;
    for (let i = 0; i < frameSamples; i += 2) {
      const v = data[s + i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / (frameSamples / 2));
    activeFlags.push(rms >= thresholdRms);
  }

  if (!activeFlags.length) return [clip];

  // Fill micro pauses shorter than minSilenceSec inside speech
  const minSilentFrames = Math.max(2, Math.round(minSilenceSec / frameSec));
  let silentRun = 0;
  for (let i = 0; i < activeFlags.length; i++) {
    if (!activeFlags[i]) {
      silentRun++;
    } else {
      if (silentRun > 0 && silentRun < minSilentFrames && i - silentRun > 0) {
        for (let k = i - silentRun; k < i; k++) activeFlags[k] = true;
      }
      silentRun = 0;
    }
  }

  // Group contiguous active regions with +-0.08s padding
  const segments: Array<{ inRel: number; outRel: number }> = [];
  let segStart = -1;
  for (let i = 0; i < activeFlags.length; i++) {
    if (activeFlags[i] && segStart < 0) {
      segStart = i;
    } else if (!activeFlags[i] && segStart >= 0) {
      segments.push({
        inRel: Math.max(0, segStart * frameSec - 0.06),
        outRel: Math.min(clip.dur, i * frameSec + 0.08),
      });
      segStart = -1;
    }
  }
  if (segStart >= 0) {
    segments.push({
      inRel: Math.max(0, segStart * frameSec - 0.06),
      outRel: clip.dur,
    });
  }

  const cleanSegments = segments.filter((seg) => seg.outRel - seg.inRel >= 0.25);
  if (!cleanSegments.length || (cleanSegments.length === 1 && cleanSegments[0].outRel - cleanSegments[0].inRel > clip.dur * 0.92)) {
    return [clip];
  }

  let timelineCursor = clip.startOffset;
  return cleanSegments.map((seg, idx) => {
    const segDur = Number((seg.outRel - seg.inRel).toFixed(2));
    const item: AudioClip = {
      ...clip,
      id: idx === 0 ? clip.id : `${clip.id}_rs_${idx}`,
      startOffset: Number(timelineCursor.toFixed(2)),
      inPoint: Number((clip.inPoint + seg.inRel).toFixed(2)),
      dur: segDur,
      fadeIn: Math.min(0.05, clip.fadeIn),
      fadeOut: Math.min(0.05, clip.fadeOut),
    };
    timelineCursor += segDur + 0.04;
    return item;
  });
}

/**
 * Computes horizontal subject-follow pan track [-1..1] across a visual clip
 * for 16:9 -> 9:16 Auto-Reframe by measuring vertical edge/luminance saliency columns.
 */
export async function analyzeSubjectFollowPan(
  clip: VisualClip,
  sampleCount = 6
): Promise<number[]> {
  const asset = mediaRegistry.getAsset(clip.assetId);
  if (!asset) return [0, 0];

  const probeCanvas = document.createElement('canvas');
  const w = 96;
  const h = 54;
  probeCanvas.width = w;
  probeCanvas.height = h;
  const ctx = probeCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [0, 0];

  const measureSourceCentroid = (src: CanvasImageSource): number => {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h).data;
    let totalWeight = 0;
    let weightedX = 0;
    for (let y = 6; y < h - 6; y++) {
      for (let x = 2; x < w - 2; x++) {
        const idx = (y * w + x) * 4;
        const leftIdx = (y * w + (x - 1)) * 4;
        const lum = img[idx] * 0.3 + img[idx + 1] * 0.59 + img[idx + 2] * 0.11;
        const lumL = img[leftIdx] * 0.3 + img[leftIdx + 1] * 0.59 + img[leftIdx + 2] * 0.11;
        const edge = Math.abs(lum - lumL);
        const weight = edge * 2.2 + (lum > 35 && lum < 235 ? 4 : 0.5);
        totalWeight += weight;
        weightedX += (x / (w - 1)) * weight;
      }
    }
    if (totalWeight <= 0) return 0;
    const centerNorm = weightedX / totalWeight; // 0..1
    return clamp((centerNorm - 0.5) * 2.4, -0.85, 0.85);
  };

  if (clip.kind === 'image' && asset.bitmap) {
    const c = measureSourceCentroid(asset.bitmap);
    return [Number((c * 0.85).toFixed(2)), Number(c.toFixed(2))];
  }

  if (clip.kind === 'video') {
    const vid = mediaRegistry.getOrCreateClipVideo(clip.id, clip.assetId);
    if (!vid) return [0, 0];
    const pts: number[] = [];
    const span = Math.max(0.2, Math.min(clip.dur * (clip.speed || 1), Math.max(0.2, clip.sourceDuration - clip.inPoint)));
    for (let i = 0; i < sampleCount; i++) {
      const frac = sampleCount === 1 ? 0.5 : i / (sampleCount - 1);
      await seekVideoElement(vid, clip.inPoint + frac * span, 200);
      pts.push(Number(measureSourceCentroid(vid).toFixed(2)));
    }
    return pts.length ? pts : [0, 0];
  }

  return [0, 0];
}
