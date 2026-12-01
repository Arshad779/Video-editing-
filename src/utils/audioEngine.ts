import type {
  AudioClip,
  ComputedTimelineClip,
  ProjectSettings,
  VisualClip,
} from '../types/editor';
import { mediaRegistry } from './mediaRegistry';
import { clamp, interpolateAudioVolumeKeyframes } from './timelineMath';

let whooshNoiseBuf: AudioBuffer | null = null;

function playWhoosh(ac: AudioContext, at: number, dst: AudioNode): void {
  if (!whooshNoiseBuf || whooshNoiseBuf.sampleRate !== ac.sampleRate) {
    const b = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.5), ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    whooshNoiseBuf = b;
  }
  const n = ac.createBufferSource();
  n.buffer = whooshNoiseBuf;
  const f = ac.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(400, at);
  f.frequency.exponentialRampToValueAtTime(5000, at + 0.4);
  const g = ac.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(0.45, at + 0.14);
  g.gain.linearRampToValueAtTime(0, at + 0.45);
  n.connect(f);
  f.connect(g);
  g.connect(dst);
  n.start(at);
  n.stop(at + 0.5);
}

export interface ActiveAudioSession {
  stop: () => void;
}

/**
 * Schedules multi-track Web Audio playback from timeline cursor `startAtSec`
 * to `totalDuration` with per-clip trim, fade-in/out, mute/solo, looping,
 * voice noise-reduction EQ, and automatic music ducking during narration.
 */
export function startAudioSession(
  ac: AudioContext,
  destination: AudioNode,
  startAtSec: number,
  totalDuration: number,
  audioClips: AudioClip[],
  v1Timeline: ComputedTimelineClip[],
  v2Overlays: VisualClip[],
  settings: ProjectSettings
): ActiveAudioSession {
  const T0 = ac.currentTime + 0.04;
  const sources: AudioBufferSourceNode[] = [];

  const masterGain = ac.createGain();
  masterGain.connect(destination);
  masterGain.gain.setValueAtTime(1, T0);

  const anySolo = settings.audioTracks.some((tr) => tr.solo);
  const isTrackAudible = (trackIdx: 0 | 1 | 2) => {
    const cfg = settings.audioTracks[trackIdx];
    if (!cfg || cfg.muted) return false;
    if (anySolo && !cfg.solo) return false;
    return true;
  };

  // Compute Voice active windows for Audio Ducking on Music (Track 1)
  const voiceWindows: Array<{ a: number; b: number }> = [];
  if (settings.audioDucking && isTrackAudible(0)) {
    for (const clip of audioClips) {
      if (clip.track !== 0 || clip.muted || clip.volume <= 0) continue;
      const a = Math.max(0, clip.startOffset + clip.delay);
      const b = Math.min(totalDuration, a + clip.dur);
      if (b > a) voiceWindows.push({ a, b });
    }
    if (voiceWindows.length === 0) {
      for (const x of v1Timeline) {
        if (x.clip.kind === 'video' && !x.clip.muted && x.clip.volume > 0 && !x.clip.freezeFrame) {
          const asset = mediaRegistry.getAsset(x.clip.assetId);
          if (asset?.audioBuffer) voiceWindows.push({ a: x.a, b: x.b });
        }
      }
      for (const ov of v2Overlays) {
        if (ov.kind === 'video' && !ov.muted && ov.volume > 0 && !ov.freezeFrame) {
          const asset = mediaRegistry.getAsset(ov.assetId);
          if (asset?.audioBuffer) {
            voiceWindows.push({
              a: Math.max(0, ov.startTime),
              b: Math.min(totalDuration, ov.startTime + ov.dur),
            });
          }
        }
      }
    }
  }

  for (const clip of audioClips) {
    if (clip.muted || !isTrackAudible(clip.track)) continue;
    const asset = mediaRegistry.getAsset(clip.assetId);
    if (!asset?.audioBuffer) continue;

    const clipStart = Math.max(0, clip.startOffset + clip.delay);
    const clipEnd = Math.min(totalDuration, clipStart + clip.dur);
    if (clipEnd <= startAtSec || clipStart >= totalDuration) continue;

    const trackVol = (settings.audioTracks[clip.track]?.volume ?? 100) / 100;
    const baseGainVal = clamp((clip.volume / 100) * trackVol, 0, 2);

    const src = ac.createBufferSource();
    src.buffer = asset.audioBuffer;
    src.loop = clip.loop;
    if (clip.loop) {
      src.loopStart = clamp(clip.inPoint, 0, Math.max(0, asset.audioBuffer.duration - 0.1));
      src.loopEnd = asset.audioBuffer.duration;
    }

    const clipGain = ac.createGain();
    let lastNode: AudioNode = src;

    if (clip.noiseReduction) {
      // High-pass rumble filter + gentle de-hiss low-pass
      const hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 90;
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 11500;
      lastNode.connect(hp);
      hp.connect(lp);
      lastNode = lp;
    }

    // Optional music ducking gain node
    const duckGain = ac.createGain();
    duckGain.gain.setValueAtTime(1, T0);
    if (clip.track === 1 && settings.audioDucking && voiceWindows.length > 0) {
      const duckLevel = clamp(settings.duckingAmount, 0.1, 0.85);
      for (const vw of voiceWindows) {
        if (vw.b <= startAtSec) continue;
        const tStart = T0 + Math.max(0, vw.a - startAtSec);
        const tEnd = T0 + Math.max(0, vw.b - startAtSec);
        duckGain.gain.setValueAtTime(1, Math.max(T0, tStart - 0.18));
        duckGain.gain.linearRampToValueAtTime(duckLevel, tStart + 0.08);
        duckGain.gain.setValueAtTime(duckLevel, Math.max(tStart + 0.08, tEnd - 0.12));
        duckGain.gain.linearRampToValueAtTime(1, tEnd + 0.25);
      }
    }

    lastNode.connect(clipGain);
    clipGain.connect(duckGain);
    duckGain.connect(masterGain);

    // Compute exact schedule offsets relative to startAtSec
    const whenOffset = Math.max(0, clipStart - startAtSec);
    const seekIntoClip = Math.max(0, startAtSec - clipStart);
    const playDur = clipEnd - Math.max(startAtSec, clipStart);
    const bufOffset = clip.loop
      ? (clip.inPoint + seekIntoClip) % Math.max(0.05, asset.audioBuffer.duration)
      : clamp(clip.inPoint + seekIntoClip, 0, Math.max(0, asset.audioBuffer.duration - 0.05));

    const schedStart = T0 + whenOffset;
    const schedEnd = schedStart + playDur;

    // Fade in / Fade out + Volume keyframes envelopes
    const fi = Math.min(clip.fadeIn || 0, clip.dur * 0.45);
    const fo = Math.min(clip.fadeOut || 0, clip.dur * 0.45);
    const hasVolKf = Boolean(clip.volumeKeyframes && clip.volumeKeyframes.length > 0);

    if (hasVolKf) {
      const sampleStep = Math.max(0.1, playDur / 24);
      const steps = Math.max(2, Math.ceil(playDur / sampleStep));
      for (let si = 0; si <= steps; si++) {
        const dt = Math.min(playDur, (si / steps) * playDur);
        const relSec = seekIntoClip + dt;
        const normT = clip.dur > 0 ? clamp(relSec / clip.dur, 0, 1) : 0;
        const kfVol = interpolateAudioVolumeKeyframes(clip.volumeKeyframes, normT, clip.volume);
        let gainVal = clamp((kfVol / 100) * trackVol, 0, 2);
        if (fi > 0 && relSec < fi) gainVal *= relSec / fi;
        if (fo > 0 && relSec > clip.dur - fo) {
          gainVal *= Math.max(0, (clip.dur - relSec) / fo);
        }
        const atTime = schedStart + dt;
        if (si === 0) clipGain.gain.setValueAtTime(gainVal, atTime);
        else clipGain.gain.linearRampToValueAtTime(gainVal, atTime);
      }
    } else {
      clipGain.gain.setValueAtTime(baseGainVal, schedStart);
      if (fi > 0 && seekIntoClip < fi) {
        const curFactor = seekIntoClip / fi;
        clipGain.gain.setValueAtTime(baseGainVal * curFactor, schedStart);
        clipGain.gain.linearRampToValueAtTime(baseGainVal, schedStart + (fi - seekIntoClip));
      }
      if (fo > 0) {
        const fadeStartRel = clip.dur - fo;
        if (seekIntoClip < clip.dur) {
          const tFadeBegin = Math.max(schedStart, T0 + (clipStart + fadeStartRel - startAtSec));
          clipGain.gain.setValueAtTime(baseGainVal, tFadeBegin);
          clipGain.gain.linearRampToValueAtTime(0, schedEnd);
        }
      }
    }

    try {
      if (clip.loop) {
        src.start(schedStart, bufOffset, playDur);
      } else {
        const remainingBuf = Math.max(0.02, asset.audioBuffer.duration - bufOffset);
        src.start(schedStart, bufOffset, Math.min(playDur, remainingBuf));
      }
      sources.push(src);
    } catch {
      // ignore invalid audio start
    }
  }

  // Schedule embedded video clip audio
  const scheduleVideoAudio = (
    clip: VisualClip,
    clipStart: number,
    clipDur: number
  ) => {
    if (clip.muted || clip.volume <= 0 || clip.freezeFrame) return;
    const asset = mediaRegistry.getAsset(clip.assetId);
    if (!asset?.audioBuffer) return;
    const clipEnd = clipStart + clipDur;
    if (clipEnd <= startAtSec || clipStart >= totalDuration) return;

    const src = ac.createBufferSource();
    src.buffer = asset.audioBuffer;
    const spd = clamp(clip.speed || 1, 0.1, 8);
    src.playbackRate.value = spd;
    const g = ac.createGain();
    g.gain.value = clamp(clip.volume / 100, 0, 1.5);
    src.connect(g);
    g.connect(masterGain);

    const whenOffset = Math.max(0, clipStart - startAtSec);
    const seekIntoClip = Math.max(0, startAtSec - clipStart);
    const playDur = clipEnd - Math.max(startAtSec, clipStart);
    const bufOffset = clamp(
      clip.inPoint + seekIntoClip * spd,
      0,
      Math.max(0, asset.audioBuffer.duration - 0.05)
    );
    try {
      src.start(T0 + whenOffset, bufOffset, playDur);
      sources.push(src);
    } catch {
      // ignore
    }
  };

  for (const x of v1Timeline) {
    scheduleVideoAudio(x.clip, x.a, x.d);
  }
  for (const ov of v2Overlays) {
    scheduleVideoAudio(ov, ov.startTime, ov.dur);
  }

  // Transition Whoosh SFX
  if (settings.whooshSfx && isTrackAudible(2)) {
    const sg = ac.createGain();
    sg.gain.value = 0.55;
    sg.connect(masterGain);
    v1Timeline.forEach((x, idx) => {
      if (idx > 0 && x.tr !== 'cut' && x.a >= startAtSec) {
        playWhoosh(ac, T0 + (x.a - startAtSec) - 0.04, sg);
      }
    });
  }

  return {
    stop: () => {
      for (const s of sources) {
        try {
          s.stop();
          s.disconnect();
        } catch {
          // ignore already stopped
        }
      }
      try {
        masterGain.disconnect();
      } catch {
        // ignore
      }
    },
  };
}
