import type {
  AudioClip,
  CaptionItem,
  CaptionWord,
  ComputedTimelineClip,
  VisualClip,
} from '../types/editor';
import { mediaRegistry } from './mediaRegistry';
import { clamp } from './timelineMath';

export const ASR_SAMPLE_RATE = 16000;
export const ASR_CHUNK_SECONDS = 25;
export const ASR_CHUNK_TIMEOUT_MS = 45000;
export const ASR_MAX_RETRIES = 3;

export interface WhisperChunkOutput {
  text: string;
  timestamp: [number | null, number | null];
}

export interface WhisperPipelineOutput {
  text: string;
  chunks?: WhisperChunkOutput[];
}

export type WhisperInferFn = (
  pcm: Float32Array,
  opts: Record<string, unknown>
) => Promise<WhisperPipelineOutput>;

type TransformersModule = {
  env?: {
    allowLocalModels?: boolean;
    useBrowserCache?: boolean;
  };
  pipeline: (
    task: string,
    model: string,
    opts?: Record<string, unknown>
  ) => Promise<WhisperInferFn>;
};

let cachedPipeline: WhisperInferFn | null = null;
let cachedModelName = '';

export interface ExtractedSpeechAudio {
  pcm: Float32Array;
  duration: number;
  hasVideoAudio: boolean;
  hasVoiceOver: boolean;
  sourceSummary: string;
}

export interface AudioChunkRange {
  index: number;
  startSec: number;
  endSec: number;
  startSample: number;
  endSample: number;
}

export interface TranscriptionResult {
  captions: CaptionItem[];
  totalChunks: number;
  skippedChunks: number;
  warning: string | null;
}

function makeAbortError(message = 'Caption generation was cancelled.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw makeAbortError();
  }
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(makeAbortError());
  return new Promise((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      reject(makeAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function withTimeoutAndAbort<T>(
  work: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
  timeoutMessage = 'Speech chunk timed out.'
): Promise<T> {
  throwIfAborted(signal);
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      globalThis.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const timer = globalThis.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(timeoutMessage));
    }, timeoutMs);
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(makeAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    work.then(
      (res) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}

export function describeSpeechSources(
  audioClips: AudioClip[],
  v1Timeline: ComputedTimelineClip[],
  v2Overlays: VisualClip[]
): {
  hasVoiceOver: boolean;
  hasVideoAudio: boolean;
  hasAnyVisualOrAudio: boolean;
  label: string;
} {
  const hasVoiceOver = audioClips.some(
    (a) =>
      a.track === 0 &&
      !a.muted &&
      a.volume > 0 &&
      Boolean(mediaRegistry.getAsset(a.assetId)?.audioBuffer)
  );
  const hasVideoAudio =
    v1Timeline.some(
      (x) =>
        x.clip.kind === 'video' &&
        !x.clip.muted &&
        x.clip.volume > 0 &&
        !x.clip.freezeFrame &&
        Boolean(mediaRegistry.getAsset(x.clip.assetId)?.audioBuffer)
    ) ||
    v2Overlays.some(
      (ov) =>
        ov.kind === 'video' &&
        !ov.muted &&
        ov.volume > 0 &&
        !ov.freezeFrame &&
        Boolean(mediaRegistry.getAsset(ov.assetId)?.audioBuffer)
    );

  const hasAnyVisualOrAudio =
    audioClips.some((a) => !a.muted) ||
    v1Timeline.some((x) => x.clip.kind === 'video' && !x.clip.muted) ||
    v2Overlays.some((ov) => ov.kind === 'video' && !ov.muted);

  let label = 'No active speech audio detected';
  if (hasVoiceOver && hasVideoAudio) {
    label = 'Video Original Audio + Voice-Over (A1)';
  } else if (hasVoiceOver) {
    label = 'Imported Voice-Over Audio (A1)';
  } else if (hasVideoAudio) {
    label = 'Video Original Audio (V1/V2)';
  }

  return { hasVoiceOver, hasVideoAudio, hasAnyVisualOrAudio, label };
}

/**
 * Renders an exact 16 kHz mono mix of the timeline's spoken tracks
 * (unmuted A1 voice-over clips + unmuted V1/V2 video audio tracks),
 * preserving exact timeline timestamps, trims, playback speed, and delays.
 */
export async function extractTimelineAudioForASR(
  totalDuration: number,
  audioClips: AudioClip[],
  v1Timeline: ComputedTimelineClip[],
  v2Overlays: VisualClip[],
  signal?: AbortSignal
): Promise<ExtractedSpeechAudio> {
  throwIfAborted(signal);
  const sourcesInfo = describeSpeechSources(audioClips, v1Timeline, v2Overlays);
  if (!sourcesInfo.hasVoiceOver && !sourcesInfo.hasVideoAudio) {
    throw new Error(
      'No audio track found in your video or voice-over. Import a video with sound or add a voice-over audio file first.'
    );
  }

  const dur = Math.max(0.5, totalDuration);
  const sampleRate = ASR_SAMPLE_RATE;
  const oc = new OfflineAudioContext(1, Math.ceil(dur * sampleRate), sampleRate);

  let scheduledCount = 0;

  // 1. Voice-Over clips (Track 0 / A1)
  for (const clip of audioClips) {
    if (clip.track !== 0 || clip.muted || clip.volume <= 0) continue;
    const asset = mediaRegistry.getAsset(clip.assetId);
    if (!asset?.audioBuffer) continue;

    const clipStart = Math.max(0, clip.startOffset + clip.delay);
    const clipEnd = Math.min(dur, clipStart + clip.dur);
    const playDur = clipEnd - clipStart;
    if (playDur <= 0.05) continue;

    const src = oc.createBufferSource();
    src.buffer = asset.audioBuffer;
    const g = oc.createGain();
    g.gain.value = clamp(clip.volume / 100, 0, 1.5);
    src.connect(g);
    g.connect(oc.destination);

    const offset = clamp(
      clip.inPoint,
      0,
      Math.max(0, asset.audioBuffer.duration - 0.05)
    );
    const avail = Math.max(0.02, asset.audioBuffer.duration - offset);
    src.start(clipStart, offset, Math.min(playDur, avail));
    scheduledCount++;
  }

  // 2. Original Video Clip Audio (V1 & V2)
  const scheduleVideoClipAudio = (
    clip: VisualClip,
    clipStart: number,
    clipDur: number
  ) => {
    if (
      clip.kind !== 'video' ||
      clip.muted ||
      clip.volume <= 0 ||
      clip.freezeFrame
    ) {
      return;
    }
    const asset = mediaRegistry.getAsset(clip.assetId);
    if (!asset?.audioBuffer) return;

    const playDur = Math.min(dur - clipStart, clipDur);
    if (clipStart < 0 || playDur <= 0.05) return;

    const speed = clamp(clip.speed || 1, 0.1, 8);
    const src = oc.createBufferSource();
    src.buffer = asset.audioBuffer;
    src.playbackRate.value = speed;
    const g = oc.createGain();
    g.gain.value = clamp(clip.volume / 100, 0, 1.5);
    src.connect(g);
    g.connect(oc.destination);

    const offset = clamp(
      clip.inPoint,
      0,
      Math.max(0, asset.audioBuffer.duration - 0.05)
    );
    const availSourceDur = Math.max(0.02, asset.audioBuffer.duration - offset);
    src.start(clipStart, offset, Math.min(playDur * speed, availSourceDur));
    scheduledCount++;
  };

  for (const x of v1Timeline) {
    scheduleVideoClipAudio(x.clip, x.a, x.d);
  }
  for (const ov of v2Overlays) {
    scheduleVideoClipAudio(ov, ov.startTime, ov.dur);
  }

  if (scheduledCount === 0) {
    throw new Error(
      'No audible speech track could be scheduled from the timeline.'
    );
  }

  const rendered = await oc.startRendering();
  throwIfAborted(signal);
  const pcm = rendered.getChannelData(0);

  let peak = 0;
  let sumSq = 0;
  const step = Math.max(1, Math.floor(pcm.length / 40000));
  let sampled = 0;
  for (let i = 0; i < pcm.length; i += step) {
    const v = Math.abs(pcm[i]);
    if (v > peak) peak = v;
    sumSq += v * v;
    sampled++;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, sampled));

  if (peak < 0.002 || rms < 0.00018) {
    throw new Error(
      'This video or voice track is silent (no audible speech detected). Unmute your spoken audio or import a clear voice recording.'
    );
  }

  return {
    pcm,
    duration: dur,
    hasVideoAudio: sourcesInfo.hasVideoAudio,
    hasVoiceOver: sourcesInfo.hasVoiceOver,
    sourceSummary: sourcesInfo.label,
  };
}

/**
 * Re-distributes existing duration [a, b] across edited words cleanly when
 * user edits a caption line manually without touching individual word rows.
 */
export function buildWordsForEditedText(
  text: string,
  a: number,
  b: number
): CaptionWord[] {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return [];
  const totalDur = Math.max(0.2, b - a);
  const weights = parts.map((w) => Math.max(2, w.length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
  let cursor = a;
  return parts.map((word, idx) => {
    const share = (totalDur * weights[idx]) / totalWeight;
    const end = idx === parts.length - 1 ? b : cursor + share;
    const w: CaptionWord = {
      text: word,
      a: Number(cursor.toFixed(2)),
      b: Number(Math.max(cursor + 0.06, end).toFixed(2)),
    };
    cursor = w.b;
    return w;
  });
}

/**
 * Splits long audio into 20-30s chunks (target 25s), snapping boundary cuts
 * onto the quietest pause window within +-1.5s so words are never sliced mid-syllable.
 */
export function computeAudioChunkRanges(
  pcm: Float32Array,
  duration: number,
  sampleRate = ASR_SAMPLE_RATE,
  targetChunkSec = ASR_CHUNK_SECONDS
): AudioChunkRange[] {
  const totalSamples = pcm.length;
  const effectiveDuration = Math.max(
    0.1,
    Math.min(duration, totalSamples / sampleRate || duration)
  );
  const clampedTarget = clamp(targetChunkSec, 20, 30);

  if (effectiveDuration <= 30) {
    return [
      {
        index: 0,
        startSec: 0,
        endSec: Number(effectiveDuration.toFixed(3)),
        startSample: 0,
        endSample: totalSamples,
      },
    ];
  }

  const ranges: AudioChunkRange[] = [];
  let startSec = 0;
  let idx = 0;

  while (startSec < effectiveDuration - 0.05) {
    const remaining = effectiveDuration - startSec;
    if (remaining <= 30) {
      ranges.push({
        index: idx++,
        startSec: Number(startSec.toFixed(3)),
        endSec: Number(effectiveDuration.toFixed(3)),
        startSample: Math.floor(startSec * sampleRate),
        endSample: totalSamples,
      });
      break;
    }

    const idealEnd = startSec + clampedTarget;
    // Leave at least 5s for next chunk unless we extend to total
    const minSearchSec = Math.max(startSec + 20, idealEnd - 1.5);
    const maxSearchSec = Math.min(effectiveDuration - 2, startSec + 29.5, idealEnd + 1.5);

    let bestCutSec = clamp(idealEnd, minSearchSec, Math.max(minSearchSec, maxSearchSec));
    if (maxSearchSec > minSearchSec + 0.1) {
      const winSamples = Math.max(160, Math.floor(0.04 * sampleRate));
      const startSample = Math.floor(minSearchSec * sampleRate);
      const endSample = Math.min(totalSamples - winSamples, Math.floor(maxSearchSec * sampleRate));
      let lowestEnergy = Number.POSITIVE_INFINITY;
      for (let s = startSample; s <= endSample; s += winSamples) {
        let sumSq = 0;
        for (let k = 0; k < winSamples; k++) {
          const v = pcm[s + k] || 0;
          sumSq += v * v;
        }
        if (sumSq < lowestEnergy) {
          lowestEnergy = sumSq;
          bestCutSec = (s + winSamples / 2) / sampleRate;
        }
      }
    }

    const cutSample = Math.min(
      totalSamples,
      Math.max(Math.floor((startSec + 1) * sampleRate), Math.floor(bestCutSec * sampleRate))
    );
    const actualEndSec = cutSample / sampleRate;
    ranges.push({
      index: idx++,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(actualEndSec.toFixed(3)),
      startSample: Math.floor(startSec * sampleRate),
      endSample: cutSample,
    });
    startSec = actualEndSec;
  }

  return ranges;
}

function measureChunkEnergy(chunkPcm: Float32Array): { peak: number; rms: number } {
  if (!chunkPcm.length) return { peak: 0, rms: 0 };
  let peak = 0;
  let sumSq = 0;
  const step = Math.max(1, Math.floor(chunkPcm.length / 8000));
  let count = 0;
  for (let i = 0; i < chunkPcm.length; i += step) {
    const v = Math.abs(chunkPcm[i]);
    if (v > peak) peak = v;
    sumSq += v * v;
    count++;
  }
  return { peak, rms: Math.sqrt(sumSq / Math.max(1, count)) };
}

function convertChunkOutputToTimelineWords(
  out: WhisperPipelineOutput,
  chunkStartSec: number,
  chunkEndSec: number,
  totalDuration: number,
  usedWordTimestamps: boolean
): CaptionWord[] {
  const maxEnd = Math.min(totalDuration, chunkEndSec);
  const recognizedText = (
    out.text ||
    out.chunks?.map((c) => c.text).join(' ') ||
    ''
  ).trim();
  if (!recognizedText) return [];

  const chunks =
    out.chunks && out.chunks.length
      ? out.chunks
      : [{ text: recognizedText, timestamp: [0, maxEnd - chunkStartSec] as [number, number] }];

  const words: CaptionWord[] = [];

  if (usedWordTimestamps) {
    chunks.forEach((chunk, i) => {
      const token = (chunk.text || '').trim();
      if (!token) return;
      const relA = chunk.timestamp?.[0] ?? 0;
      const rawRelEnd = chunk.timestamp?.[1];
      const nextRelStart = chunks[i + 1]?.timestamp?.[0];

      const a = clamp(chunkStartSec + Math.max(0, relA), chunkStartSec, maxEnd - 0.06);
      const relB =
        rawRelEnd != null && rawRelEnd > relA
          ? rawRelEnd
          : nextRelStart != null && nextRelStart > relA
          ? nextRelStart
          : relA + 0.35;
      const b = clamp(chunkStartSec + relB, a + 0.06, Math.min(totalDuration, maxEnd + 0.25));

      if (/^[.,!?;:۔،؟।॥]+$/.test(token) && words.length > 0) {
        words[words.length - 1].text += token;
        words[words.length - 1].b = Number(
          Math.max(words[words.length - 1].b, b).toFixed(2)
        );
      } else {
        const subWords = token.split(/\s+/).filter(Boolean);
        if (subWords.length === 1) {
          words.push({
            text: subWords[0],
            a: Number(a.toFixed(2)),
            b: Number(b.toFixed(2)),
          });
        } else {
          words.push(...buildWordsForEditedText(token, a, b));
        }
      }
    });
  } else {
    chunks.forEach((chunk, i) => {
      const txt = (chunk.text || '').trim();
      if (!txt) return;
      const relA = chunk.timestamp?.[0] ?? 0;
      let relB = chunk.timestamp?.[1];
      if (relB == null || relB <= relA) {
        relB = chunks[i + 1]?.timestamp?.[0] ?? maxEnd - chunkStartSec;
      }
      const s0 = clamp(chunkStartSec + Math.max(0, relA), chunkStartSec, maxEnd - 0.15);
      const end = clamp(
        chunkStartSec + Math.max(relA + 0.25, relB),
        s0 + 0.2,
        Math.min(totalDuration, maxEnd + 0.25)
      );
      words.push(...buildWordsForEditedText(txt, s0, end));
    });
  }

  return words;
}

function normalizeAndSortWords(words: CaptionWord[], duration: number): CaptionWord[] {
  const clean = words
    .filter((w) => w.text.trim().length > 0)
    .map((w) => {
      const a = clamp(w.a, 0, Math.max(0, duration - 0.06));
      const b = clamp(w.b, a + 0.06, duration);
      return { text: w.text.trim(), a: Number(a.toFixed(2)), b: Number(b.toFixed(2)) };
    })
    .sort((x, y) => x.a - y.a);

  for (let i = 1; i < clean.length; i++) {
    if (clean[i].a < clean[i - 1].a) {
      clean[i].a = clean[i - 1].a;
    }
    if (clean[i].b <= clean[i].a) {
      clean[i].b = Number(Math.min(duration, clean[i].a + 0.08).toFixed(2));
    }
  }
  return clean;
}

export function groupWordsIntoCaptions(
  rawWords: CaptionWord[],
  wordsPerCaption: number,
  duration = Number.POSITIVE_INFINITY
): CaptionItem[] {
  const cleanWords = rawWords.filter((w) => w.text.trim().length > 0);
  if (!cleanWords.length) return [];

  const step = Math.max(1, Math.min(12, Math.round(wordsPerCaption || 5)));
  const maxGapSec = 1.1;
  const items: CaptionItem[] = [];
  let current: CaptionWord[] = [];

  const flushCurrent = () => {
    if (!current.length) return;
    const first = current[0];
    const last = current[current.length - 1];
    const a = Number(Math.max(0, first.a).toFixed(2));
    const maxB = Number.isFinite(duration) ? duration : last.b + 1;
    const b = Number(Math.min(maxB, Math.max(a + 0.25, last.b)).toFixed(2));
    items.push({
      id: 'cap_' + Math.random().toString(36).slice(2, 9),
      text: current.map((w) => w.text).join(' '),
      a,
      b,
      words: current.map((w) => ({
        text: w.text,
        a: Number(w.a.toFixed(2)),
        b: Number(Math.min(b, Math.max(w.a + 0.06, w.b)).toFixed(2)),
      })),
    });
    current = [];
  };

  for (let i = 0; i < cleanWords.length; i++) {
    const w = cleanWords[i];
    if (current.length > 0) {
      const prev = current[current.length - 1];
      const gap = w.a - prev.b;
      const endsSentence =
        /[.!?۔؟।॥]$/.test(prev.text) && current.length >= 2;
      if (current.length >= step || gap > maxGapSec || endsSentence) {
        flushCurrent();
      }
    }
    current.push(w);
  }
  flushCurrent();

  // Clamp adjacent overlaps cleanly
  for (let i = 1; i < items.length; i++) {
    if (items[i].a < items[i - 1].b) {
      const mid = Number(((items[i].a + items[i - 1].b) / 2).toFixed(2));
      items[i - 1].b = Math.max(items[i - 1].a + 0.2, mid);
      items[i].a = Math.min(items[i].b - 0.2, items[i - 1].b);
    }
  }

  return items;
}

/**
 * Sequential 20-30s chunk queue with per-chunk timeout, up to 3 retries on failure,
 * automatic chunk skip on persistent error, abort support, and exact timeline offset merging.
 */
export async function transcribePcmInChunkQueue(
  pcm: Float32Array,
  duration: number,
  inferFn: WhisperInferFn,
  options: {
    language: string;
    wordsPerCaption: number;
    chunkSeconds?: number;
    chunkTimeoutMs?: number;
    maxRetries?: number;
    retryDelayMs?: number;
    signal?: AbortSignal;
    onProgress?: (message: string, percent: number) => void;
    progressStartPct?: number;
    progressEndPct?: number;
  }
): Promise<TranscriptionResult> {
  const ranges = computeAudioChunkRanges(
    pcm,
    duration,
    ASR_SAMPLE_RATE,
    options.chunkSeconds ?? ASR_CHUNK_SECONDS
  );
  const maxRetries = options.maxRetries ?? ASR_MAX_RETRIES;
  const timeoutMs = options.chunkTimeoutMs ?? ASR_CHUNK_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? 350;
  const pStart = options.progressStartPct ?? 20;
  const pEnd = options.progressEndPct ?? 95;

  const baseOpts: Record<string, unknown> = {
    chunk_length_s: 30,
    stride_length_s: 4,
    task: 'transcribe',
  };
  if (options.language && options.language !== 'auto') {
    baseOpts.language = options.language;
  }

  const allWords: CaptionWord[] = [];
  let skippedChunks = 0;
  const failedWindows: string[] = [];

  for (let i = 0; i < ranges.length; i++) {
    throwIfAborted(options.signal);
    const range = ranges[i];
    const chunkPct = Math.round(pStart + (i / ranges.length) * (pEnd - pStart));
    const windowLabel = `${range.startSec.toFixed(0)}s–${range.endSec.toFixed(0)}s`;

    options.onProgress?.(
      `Generating captions ${chunkPct}% · Chunk ${i + 1}/${ranges.length} (${windowLabel})`,
      chunkPct
    );

    // Yield to browser event loop between chunks so UI stays responsive
    await sleepAbortable(0, options.signal);

    const chunkPcm = pcm.subarray(range.startSample, range.endSample);
    const { peak, rms } = measureChunkEnergy(chunkPcm);
    if (peak < 0.002 || rms < 0.00018) {
      continue;
    }

    let chunkSucceeded = false;
    let lastError: unknown = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      throwIfAborted(options.signal);
      if (attempt > 0) {
        options.onProgress?.(
          `Chunk ${i + 1}/${ranges.length} (${windowLabel}) failed — retrying (${attempt}/${maxRetries})…`,
          chunkPct
        );
        await sleepAbortable(retryDelayMs * attempt, options.signal);
      }

      try {
        let out: WhisperPipelineOutput | null = null;
        let usedWordTimestamps = false;

        try {
          out = await withTimeoutAndAbort(
            inferFn(chunkPcm, {
              ...baseOpts,
              return_timestamps: 'word',
            }),
            timeoutMs,
            options.signal,
            `Chunk ${i + 1} (${windowLabel}) timed out after ${Math.round(timeoutMs / 1000)}s.`
          );
          usedWordTimestamps = Boolean(out?.chunks && out.chunks.length > 0);
        } catch (wordErr) {
          if (
            isAbortError(wordErr) ||
            (wordErr instanceof Error && wordErr.message.includes('timed out'))
          ) {
            throw wordErr;
          }
          usedWordTimestamps = false;
        }

        if (!out || !out.chunks?.length) {
          try {
            const fallbackOut = await withTimeoutAndAbort(
              inferFn(chunkPcm, {
                ...baseOpts,
                return_timestamps: true,
              }),
              timeoutMs,
              options.signal,
              `Chunk ${i + 1} (${windowLabel}) timed out after ${Math.round(timeoutMs / 1000)}s.`
            );
            if (fallbackOut && (fallbackOut.text?.trim() || fallbackOut.chunks?.length)) {
              out = fallbackOut;
              usedWordTimestamps = false;
            }
          } catch (fbErr) {
            if (isAbortError(fbErr)) throw fbErr;
            if (!out?.text?.trim()) throw fbErr;
          }
        }

        if (out) {
          const chunkWords = convertChunkOutputToTimelineWords(
            out,
            range.startSec,
            range.endSec,
            duration,
            usedWordTimestamps
          );
          allWords.push(...chunkWords);
        }

        chunkSucceeded = true;
        break;
      } catch (err) {
        if (isAbortError(err)) throw err;
        lastError = err;
      }
    }

    if (!chunkSucceeded) {
      skippedChunks++;
      failedWindows.push(windowLabel);
      const errReason = lastError instanceof Error ? lastError.message : String(lastError);
      options.onProgress?.(
        `Skipped chunk ${i + 1}/${ranges.length} (${windowLabel}: ${errReason}) — continuing…`,
        Math.min(pEnd, Math.round(pStart + ((i + 1) / ranges.length) * (pEnd - pStart)))
      );
    }
  }

  throwIfAborted(options.signal);

  const normalizedWords = normalizeAndSortWords(allWords, duration);
  const captions = groupWordsIntoCaptions(
    normalizedWords,
    options.wordsPerCaption,
    duration
  );

  if (!captions.length) {
    if (skippedChunks > 0) {
      throw new Error(
        `Audio chunks (${failedWindows.join(', ')}) failed after ${maxRetries} retries each. Check your internet/device memory or switch to Whisper Tiny and tap Retry.`
      );
    }
    throw new Error(
      'No spoken words were recognized across the video. Try increasing clip volume, selecting the exact language (English, Urdu, Hindi), or switching Whisper model size.'
    );
  }

  const warning =
    skippedChunks > 0
      ? `Completed with ${skippedChunks}/${ranges.length} audio chunk(s) skipped (${failedWindows.join(', ')}) after ${maxRetries} retries. Remaining ${captions.length} captions are synced.`
      : null;

  options.onProgress?.(
    `Generated ${captions.length} synced captions across full timeline!`,
    100
  );

  return {
    captions,
    totalChunks: ranges.length,
    skippedChunks,
    warning,
  };
}

export async function transcribeTimelineSpeechWithWhisper(
  pcm: Float32Array,
  duration: number,
  options: {
    modelSize: 'tiny' | 'base' | 'small';
    language: string;
    wordsPerCaption: number;
    sourceSummary: string;
    signal?: AbortSignal;
    onProgress: (message: string, percent: number) => void;
  }
): Promise<TranscriptionResult> {
  throwIfAborted(options.signal);

  if (!cachedPipeline || cachedModelName !== options.modelSize) {
    options.onProgress(
      `Loading free Whisper (${options.modelSize}) speech model in browser…`,
      8
    );
    try {
      const transformersUrl =
        'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2';
      const T = (await withTimeoutAndAbort(
        import(/* @vite-ignore */ transformersUrl) as Promise<TransformersModule>,
        45000,
        options.signal,
        'Timed out loading browser Whisper runtime. Check connection and retry.'
      )) as TransformersModule;

      throwIfAborted(options.signal);

      if (T.env) {
        T.env.allowLocalModels = false;
        T.env.useBrowserCache = true;
      }
      const modelId = `Xenova/whisper-${options.modelSize}`;
      const fileProgress = new Map<string, { loaded: number; total: number }>();

      cachedPipeline = await withTimeoutAndAbort(
        T.pipeline('automatic-speech-recognition', modelId, {
          progress_callback: (p: {
            status?: string;
            file?: string;
            loaded?: number;
            total?: number;
            progress?: number;
          }) => {
            if (options.signal?.aborted) return;
            if (
              p.file &&
              typeof p.loaded === 'number' &&
              typeof p.total === 'number' &&
              p.total > 0
            ) {
              fileProgress.set(p.file, { loaded: p.loaded, total: p.total });
              let sumL = 0;
              let sumT = 0;
              fileProgress.forEach((v) => {
                sumL += v.loaded;
                sumT += v.total;
              });
              const overall =
                sumT > 0
                  ? Math.round((sumL / sumT) * 100)
                  : Math.round(p.progress || 0);
              const scaled = clamp(10 + Math.round(overall * 0.25), 10, 35);
              options.onProgress(
                `Downloading Whisper ${options.modelSize} model (free, cached offline)… ${overall}%`,
                scaled
              );
            } else if (p.status === 'progress' && typeof p.progress === 'number') {
              const pct = Math.round(p.progress);
              const scaled = clamp(10 + Math.round(pct * 0.25), 10, 35);
              options.onProgress(
                `Loading Whisper ${options.modelSize} model… ${pct}%`,
                scaled
              );
            }
          },
        }),
        180000,
        options.signal,
        'Timed out downloading Whisper model weights. Check internet connection or switch to Whisper Tiny.'
      );
      cachedModelName = options.modelSize;
    } catch (err) {
      cachedPipeline = null;
      cachedModelName = '';
      if (isAbortError(err)) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Could not load browser Whisper model (${msg}). Make sure your browser has internet access for first download or switch to Whisper Tiny.`
      );
    }
  }

  throwIfAborted(options.signal);
  options.onProgress(
    `Listening to ${options.sourceSummary} in 25s speech chunks…`,
    36
  );

  try {
    return await transcribePcmInChunkQueue(pcm, duration, cachedPipeline!, {
      language: options.language,
      wordsPerCaption: options.wordsPerCaption,
      signal: options.signal,
      onProgress: options.onProgress,
      progressStartPct: 36,
      progressEndPct: 97,
    });
  } catch (err) {
    if (!isAbortError(err)) {
      cachedPipeline = null;
    }
    throw err;
  }
}
