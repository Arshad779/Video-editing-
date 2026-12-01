import {
  AUTO_EDIT_STYLES,
  makeTextStyle,
  TEMPLATES_LIBRARY,
} from '../data/presets';
import type {
  AudioClip,
  AutoEditStyleId,
  CaptionItem,
  ProjectSettings,
  VisualClip,
} from '../types/editor';
import { clamp, getVoiceDuration } from './timelineMath';

export interface AutoEditResult {
  visualClips: VisualClip[];
  settings: ProjectSettings;
  captions: CaptionItem[] | null;
  seed: number;
  summary: string;
}

/**
 * Deterministic browser-based smart auto-editor.
 * Preserves user import order, computes scene durations from narration script
 * or voice length, applies template look/transitions/motion, and balances audio.
 */
export function runSmartAutoEdit(
  styleId: AutoEditStyleId,
  visualClips: VisualClip[],
  audioClips: AudioClip[],
  currentSettings: ProjectSettings
): AutoEditResult {
  const stylePreset =
    AUTO_EDIT_STYLES.find((s) => s.id === styleId) || AUTO_EDIT_STYLES[0];
  const tpl =
    TEMPLATES_LIBRARY.find((t) => t.id === stylePreset.templateId) ||
    TEMPLATES_LIBRARY[0];

  const nextSettings: ProjectSettings = {
    ...currentSettings,
    autoEditStyle: styleId,
    templateId: tpl.id,
    filter: tpl.fl,
    effectStrength: tpl.ei,
    aspectRatio: stylePreset.aspectHint || currentSettings.aspectRatio,
    globalEffects: {
      shake: tpl.x.includes('shake'),
      flash: tpl.x.includes('flash'),
      glow: tpl.x.includes('glow'),
      grain: tpl.x.includes('grain'),
      glitch: tpl.x.includes('glitch'),
      rgb: tpl.x.includes('rgb'),
      vignette: tpl.vg,
      bars: tpl.bars,
    },
    captionStyle: {
      ...currentSettings.captionStyle,
      ...makeTextStyle(tpl.ct, true),
    },
    titleStyle: {
      ...currentSettings.titleStyle,
      ...makeTextStyle(tpl.tt, false),
      anim: tpl.titleAnim,
    },
    audioDucking: true,
    audioTracks: [
      { ...currentSettings.audioTracks[0], volume: 100 },
      { ...currentSettings.audioTracks[1], volume: 26 },
      { ...currentSettings.audioTracks[2], volume: 85 },
    ],
  };

  // Preserve original clip order!
  const mainClips = visualClips.filter((c) => c.track === 0);
  const voiceDur = getVoiceDuration(audioClips);
  const scriptText = currentSettings.script.trim();
  const scriptParts = scriptText
    ? scriptText
        .split(/(?<=[.!?۔])\s+|\n+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const updatedClips = visualClips.map((c) => {
    if (c.track !== 0) return { ...c };
    const idx = mainClips.findIndex((m) => m.id === c.id);
    let dur = c.kind === 'video' ? Math.min(c.dur, c.sourceDuration) : stylePreset.defaultSec;

    if (scriptParts.length > 0 && mainClips.length > 0) {
      const a = Math.floor((idx * scriptParts.length) / mainClips.length);
      const b = Math.max(
        a + 1,
        Math.floor(((idx + 1) * scriptParts.length) / mainClips.length)
      );
      const wordsCount = scriptParts.slice(a, b).join(' ').split(/\s+/).filter(Boolean).length;
      dur = clamp(wordsCount / 2.6, 2.2, 12);
    }

    return {
      ...c,
      dur,
      fx: 'auto',
      tr: 'auto',
    };
  });

  if (voiceDur > 0) {
    nextSettings.fitToVoice = true;
    const v1 = updatedClips.filter((c) => c.track === 0);
    const sum = v1.reduce((acc, c) => acc + c.dur, 0) || 1;
    const k = voiceDur / sum;
    v1.forEach((c) => {
      c.dur = Math.max(0.4, Number((c.dur * k).toFixed(2)));
    });
  } else {
    nextSettings.fitToVoice = false;
  }

  // Do not fabricate script-estimated captions; users generate real captions from voice recognition.
  return {
    visualClips: updatedClips,
    settings: nextSettings,
    captions: null,
    seed: Math.floor(Math.random() * 97),
    summary: `Auto-edited ${mainClips.length} clips using "${stylePreset.label}" style.`,
  };
}
