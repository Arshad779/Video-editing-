import React, { useMemo, useState } from 'react';
import { Diamond, Film, Play, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import {
  ANIMATION_PRESETS_LIBRARY,
  ANIM_COMBO_OPTIONS,
  ANIM_IN_OPTIONS,
  ANIM_OUT_OPTIONS,
  EASING_OPTIONS,
  MOTION_PRESETS,
  type AnimPresetCategory,
  type AnimationPresetCard,
} from '../../data/presets';
import type {
  ClipAnimCombo,
  ClipAnimIn,
  ClipAnimOut,
  ClipAnimationConfig,
  ClipKeyframe,
  EasingType,
  TextOverlayItem,
  VisualClip,
} from '../../types/editor';
import { clamp } from '../../utils/timelineMath';

interface AnimationsPanelProps {
  selectedClip: VisualClip | null;
  selectedClipRange: { a: number; b: number; d: number } | null;
  selectedText: TextOverlayItem | null;
  currentTime: number;
  onUpdateVisualClip: (id: string, patch: Partial<VisualClip>) => void;
  onUpdateText: (id: string, patch: Partial<TextOverlayItem>) => void;
  onSeek: (t: number) => void;
  onSnapshotUndo: () => void;
}

const DEFAULT_ANIM: ClipAnimationConfig = {
  inAnim: 'none',
  inDur: 0.45,
  outAnim: 'none',
  outDur: 0.4,
  comboAnim: 'none',
  comboIntensity: 60,
  easing: 'easeInOut',
};

const ANIM_CATEGORIES: AnimPresetCategory[] = [
  'All',
  'Zoom',
  'In',
  'Out',
  'Combo',
  'Slide',
  'Spin',
  'Bounce',
  'Glitch',
  'Flip',
  'Fade',
];

function getThumbnailCssAnimation(card: AnimationPresetCard): string {
  const v = card.animValue;
  if (v === 'none') return 'none';
  if (v === 'zoomIn' || v === 'slowZoomLoop' || v === 'kenBurns' || v === 'kenBurnsLoop') {
    return 'rsAnimZoomIn 2.2s ease-in-out infinite';
  }
  if (v === 'zoomOut' || v === 'zoomOutIn' || v === 'slowZoomOutLoop' || v === 'shrink' || v === 'whipZoomOut') {
    return 'rsAnimZoomOut 2.2s ease-in-out infinite';
  }
  if (v === 'punchZoom' || v === 'whipZoom' || v === 'pulseZoom' || v === 'pulse' || v === 'heartbeat') {
    return 'rsAnimPunch 1.3s ease-in-out infinite';
  }
  if (v === 'slideLeft' || v === 'whipLeft' || v === 'panLeftLoop') {
    return 'rsAnimSlideL 1.8s ease-in-out infinite';
  }
  if (v === 'slideRight' || v === 'whipRight' || v === 'panRightLoop') {
    return 'rsAnimSlideR 1.8s ease-in-out infinite';
  }
  if (v === 'slideUp' || v === 'springUp' || v === 'curtainOpen') {
    return 'rsAnimSlideU 1.8s ease-in-out infinite';
  }
  if (v === 'slideDown' || v === 'elasticDrop') {
    return 'rsAnimSlideD 1.8s ease-in-out infinite';
  }
  if (v === 'spin' || v === 'vortexIn') {
    return 'rsAnimSpin 2.2s ease-in-out infinite';
  }
  if (v === 'spinCCW') {
    return 'rsAnimSpinCcw 2.2s ease-in-out infinite';
  }
  if (v === 'bounce' || v === 'rubber') {
    return 'rsAnimBounce 1.5s ease-in-out infinite';
  }
  if (v === 'glitchIn' || v === 'glitchOut' || v === 'glitchLoop' || v === 'flicker' || v === 'flashIn') {
    return 'rsAnimGlitch 1.2s steps(2) infinite';
  }
  if (v === 'flip' || v === 'flipOut') {
    return 'rsAnimFlipX 1.8s ease-in-out infinite';
  }
  if (v === 'flipY') {
    return 'rsAnimFlipY 1.8s ease-in-out infinite';
  }
  if (v === 'blurToSharp' || v === 'blurOut') {
    return 'rsAnimBlur 2s ease-in-out infinite';
  }
  if (v === 'float') {
    return 'rsAnimFloat 1.8s ease-in-out infinite';
  }
  if (v === 'swing' || v === 'wobble') {
    return 'rsAnimSwing 1.6s ease-in-out infinite';
  }
  if (v === 'shake' || v === 'shakeZoom') {
    return 'rsAnimShake 0.7s linear infinite';
  }
  return 'rsAnimFade 2.2s ease-in-out infinite';
}

export const AnimationsPanel: React.FC<AnimationsPanelProps> = ({
  selectedClip,
  selectedClipRange,
  selectedText,
  currentTime,
  onUpdateVisualClip,
  onUpdateText,
  onSeek,
  onSnapshotUndo,
}) => {
  const [animTab, setAnimTab] = useState<'in' | 'out' | 'combo'>('in');
  const [presetCategory, setPresetCategory] = useState<AnimPresetCategory>('All');
  const [presetQuery, setPresetQuery] = useState('');
  const [previewTick, setPreviewTick] = useState(0);

  const targetKind = selectedClip
    ? selectedClip.kind === 'image'
      ? 'Photo'
      : 'Video Clip'
    : selectedText
    ? selectedText.kind === 'sticker'
      ? 'Sticker'
      : 'Text / Overlay'
    : null;

  const activeAnim: ClipAnimationConfig =
    selectedClip?.clipAnim || selectedText?.clipAnim || DEFAULT_ANIM;

  const filteredPresets = useMemo(() => {
    const q = presetQuery.trim().toLowerCase();
    return ANIMATION_PRESETS_LIBRARY.filter((card) => {
      if (presetCategory !== 'All' && card.category !== presetCategory) return false;
      if (
        q &&
        !card.label.toLowerCase().includes(q) &&
        !card.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [presetCategory, presetQuery]);

  const patchAnim = (patch: Partial<ClipAnimationConfig>, fxHint?: string) => {
    const next = { ...activeAnim, ...patch };
    if (selectedClip) {
      onSnapshotUndo();
      onUpdateVisualClip(selectedClip.id, {
        clipAnim: next,
        ...(fxHint ? { fx: fxHint } : {}),
      });
    } else if (selectedText) {
      onSnapshotUndo();
      onUpdateText(selectedText.id, { clipAnim: next });
    }
    setPreviewTick((v) => v + 1);
  };

  const applyPresetCard = (card: AnimationPresetCard) => {
    setAnimTab(card.slot);
    if (card.slot === 'in') {
      patchAnim(
        {
          inAnim: card.animValue as ClipAnimIn,
          ...(card.defaultDur ? { inDur: card.defaultDur } : {}),
        },
        card.fxHint
      );
    } else if (card.slot === 'out') {
      patchAnim(
        {
          outAnim: card.animValue as ClipAnimOut,
          ...(card.defaultDur ? { outDur: card.defaultDur } : {}),
        },
        card.fxHint
      );
    } else {
      patchAnim(
        { comboAnim: card.animValue as ClipAnimCombo },
        card.fxHint
      );
    }
  };

  const isCardActive = (card: AnimationPresetCard): boolean => {
    if (card.slot === 'in') return activeAnim.inAnim === card.animValue;
    if (card.slot === 'out') return activeAnim.outAnim === card.animValue;
    return activeAnim.comboAnim === card.animValue;
  };

  const clipKeyframes = selectedClip?.keyframes || [];
  const normAtPlayhead = selectedClipRange
    ? clamp(
        (currentTime - selectedClipRange.a) / Math.max(0.1, selectedClipRange.d),
        0,
        1
      )
    : 0;

  const handleAddKeyframeAtPlayhead = () => {
    if (!selectedClip) return;
    onSnapshotUndo();
    const existingIdx = clipKeyframes.findIndex(
      (k) => Math.abs(k.t - normAtPlayhead) < 0.04
    );
    const nextKf: ClipKeyframe = {
      id: existingIdx >= 0 ? clipKeyframes[existingIdx].id : 'kf_' + Date.now().toString(36),
      t: Number(normAtPlayhead.toFixed(3)),
      scale: selectedClip.scale,
      posX: selectedClip.posX || 0,
      posY: selectedClip.posY || 0,
      rotation: selectedClip.rotation || 0,
      opacity: selectedClip.opacity ?? 100,
    };
    const next =
      existingIdx >= 0
        ? clipKeyframes.map((k, idx) => (idx === existingIdx ? nextKf : k))
        : [...clipKeyframes, nextKf].sort((a, b) => a.t - b.t);
    onUpdateVisualClip(selectedClip.id, { keyframes: next });
  };

  const handleDeleteKeyframe = (kfId: string) => {
    if (!selectedClip) return;
    onSnapshotUndo();
    onUpdateVisualClip(selectedClip.id, {
      keyframes: clipKeyframes.filter((k) => k.id !== kfId),
    });
  };

  const getPreviewTransformCss = (): React.CSSProperties => {
    const dur =
      animTab === 'in'
        ? activeAnim.inDur
        : animTab === 'out'
        ? activeAnim.outDur
        : 1.4;
    const val =
      animTab === 'in'
        ? activeAnim.inAnim
        : animTab === 'out'
        ? activeAnim.outAnim
        : activeAnim.comboAnim;
    const timing =
      activeAnim.easing === 'linear'
        ? 'linear'
        : activeAnim.easing === 'easeIn'
        ? 'ease-in'
        : activeAnim.easing === 'easeOut'
        ? 'ease-out'
        : activeAnim.easing === 'spring'
        ? 'cubic-bezier(0.34, 1.56, 0.64, 1)'
        : 'ease-in-out';

    if (val === 'none') return {};
    const dummyCard: AnimationPresetCard = {
      id: 'stage',
      label: 'stage',
      category: 'Zoom',
      slot: animTab,
      animValue: val,
      badge: '',
    };
    const kfRaw = getThumbnailCssAnimation(dummyCard);
    const kfName = kfRaw.split(' ')[0];
    return {
      animation: `${kfName} ${Math.max(0.35, dur * 2).toFixed(2)}s ${timing} infinite`,
    };
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-[#f1f3f8]">
          Animations &amp; Zooms ({ANIMATION_PRESETS_LIBRARY.length})
        </h4>
        <span className="text-[10px] text-[#ff9340] font-semibold truncate">
          {targetKind || 'Select clip or text'}
        </span>
      </div>

      {/* Live Preview Strip */}
      <div className="p-2.5 rounded-xl bg-[#0d0f13] border border-[#262a34] space-y-2">
        <div className="flex items-center justify-between text-[10px] text-[#8b93a5]">
          <span>Live Motion Preview ({animTab.toUpperCase()})</span>
          <button
            type="button"
            onClick={() => setPreviewTick((v) => v + 1)}
            className="px-1.5 py-0.5 rounded bg-[#21252e] hover:bg-[#2a2f3a] text-[#f1f3f8] inline-flex items-center gap-1 cursor-pointer"
          >
            <Play className="w-2.5 h-2.5 text-[#ff9340]" />
            <span>Replay</span>
          </button>
        </div>
        <div className="h-14 rounded-lg bg-[#14161b] border border-[#262a34] flex items-center justify-center overflow-hidden">
          <div
            key={`${previewTick}-${animTab}-${activeAnim.inAnim}-${activeAnim.outAnim}-${activeAnim.comboAnim}`}
            style={getPreviewTransformCss()}
            className="px-3 py-1.5 rounded-lg bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] text-white text-xs font-extrabold tracking-wide shadow-lg max-w-[85%] truncate"
          >
            {selectedClip?.name || selectedText?.text || 'CLIP MOTION'}
          </div>
        </div>
      </div>

      {!targetKind ? (
        <div className="p-3 rounded-xl bg-[#0d0f13] border border-[#262a34] text-xs text-[#8b93a5] text-center">
          Click any video, photo, text, or sticker on the timeline to apply In / Out / Combo / Zoom animations and keyframes.
        </div>
      ) : (
        <>
          {/* 55+ Categorized Visual Presets Library with Animated Thumbnails */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8b93a5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={presetQuery}
                onChange={(e) => setPresetQuery(e.target.value)}
                placeholder="Search zoom, slide, spin, glitch, bounce..."
                className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#f1f3f8] placeholder-[#8b93a5]"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {ANIM_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPresetCategory(cat)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer ${
                    presetCategory === cat
                      ? 'bg-[#ff4d2e]/15 border-[#ff4d2e] text-[#ff9340]'
                      : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5] hover:text-[#f1f3f8]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-1">
              {filteredPresets.map((card) => {
                const active = isCardActive(card);
                const animCss = getThumbnailCssAnimation(card);
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => applyPresetCard(card)}
                    className={`rounded-xl border overflow-hidden text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#ff4d2e] ring-1 ring-[#ff4d2e]'
                        : 'border-[#262a34] hover:border-[#3d4454]'
                    }`}
                  >
                    <div className="h-10 bg-[#11141c] relative flex items-center justify-center overflow-hidden">
                      <span className="absolute top-1 left-1 text-[8px] font-bold px-1 rounded bg-black/65 text-[#8b93a5]">
                        {card.slot.toUpperCase()}
                      </span>
                      <span className="absolute top-1 right-1 text-[8px] font-bold px-1 rounded bg-black/65 text-[#ff9340]">
                        {card.badge}
                      </span>
                      <div
                        style={{ animation: animCss }}
                        className="w-10 h-5 rounded bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] text-[8px] font-extrabold text-white flex items-center justify-center shadow"
                      >
                        CLIP
                      </div>
                    </div>
                    <div className="px-2 py-1 bg-[#191c22] text-[10.5px] font-semibold text-[#f1f3f8] truncate">
                      {card.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* CapCut-style In / Out / Combo Duration & Easing Fine-Tune */}
          <div className="pt-2 border-t border-[#262a34] space-y-2">
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0d0f13] border border-[#262a34]">
              {(['in', 'out', 'combo'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setAnimTab(tab)}
                  className={`py-1 rounded-md text-[11px] font-bold uppercase tracking-wide cursor-pointer ${
                    animTab === tab
                      ? 'bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] text-white'
                      : 'text-[#8b93a5] hover:text-[#f1f3f8]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {animTab === 'in' && (
              <div className="space-y-2">
                <label className="flex flex-col gap-1 text-[11px] text-[#8b93a5]">
                  <span>In Animation</span>
                  <select
                    value={activeAnim.inAnim}
                    onChange={(e) =>
                      patchAnim({ inAnim: e.target.value as ClipAnimIn })
                    }
                    className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
                  >
                    {ANIM_IN_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-[#8b93a5]">
                  <span>In Duration ({activeAnim.inDur.toFixed(2)}s)</span>
                  <input
                    type="range"
                    min={0.1}
                    max={2.5}
                    step={0.05}
                    value={activeAnim.inDur}
                    onChange={(e) => patchAnim({ inDur: Number(e.target.value) })}
                  />
                </label>
              </div>
            )}

            {animTab === 'out' && (
              <div className="space-y-2">
                <label className="flex flex-col gap-1 text-[11px] text-[#8b93a5]">
                  <span>Out Animation</span>
                  <select
                    value={activeAnim.outAnim}
                    onChange={(e) =>
                      patchAnim({ outAnim: e.target.value as ClipAnimOut })
                    }
                    className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
                  >
                    {ANIM_OUT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-[#8b93a5]">
                  <span>Out Duration ({activeAnim.outDur.toFixed(2)}s)</span>
                  <input
                    type="range"
                    min={0.1}
                    max={2.5}
                    step={0.05}
                    value={activeAnim.outDur}
                    onChange={(e) => patchAnim({ outDur: Number(e.target.value) })}
                  />
                </label>
              </div>
            )}

            {animTab === 'combo' && (
              <div className="space-y-2">
                <label className="flex flex-col gap-1 text-[11px] text-[#8b93a5]">
                  <span>Combo / Loop Animation</span>
                  <select
                    value={activeAnim.comboAnim}
                    onChange={(e) =>
                      patchAnim({ comboAnim: e.target.value as ClipAnimCombo })
                    }
                    className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
                  >
                    {ANIM_COMBO_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-[#8b93a5]">
                  <span>Loop Intensity ({activeAnim.comboIntensity}%)</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={activeAnim.comboIntensity}
                    onChange={(e) =>
                      patchAnim({ comboIntensity: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
            )}

            {/* Easing Selector */}
            <label className="flex flex-col gap-1 text-[11px] text-[#8b93a5]">
              <span>Animation Easing Curve</span>
              <select
                value={activeAnim.easing}
                onChange={(e) => patchAnim({ easing: e.target.value as EasingType })}
                className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
              >
                {EASING_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}

      {/* Keyframes & Camera Motion Presets for Selected Visual Clip */}
      {selectedClip && (
        <>
          <div className="pt-2 border-t border-[#262a34] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#f1f3f8]">
                <Diamond className="w-3.5 h-3.5 text-[#ff9340]" />
                <span>Keyframes ({clipKeyframes.length})</span>
              </div>
              <button
                type="button"
                onClick={handleAddKeyframeAtPlayhead}
                className="px-2 py-1 rounded-md bg-[#21252e] hover:bg-[#ff4d2e] border border-[#303644] text-[10.5px] font-semibold text-[#f1f3f8] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add @ {(normAtPlayhead * 100).toFixed(0)}%</span>
              </button>
            </div>

            {clipKeyframes.length === 0 ? (
              <p className="text-[10.5px] text-[#8b93a5]">
                Adjust Scale, Position, Rotation, or Opacity in the Inspector, move the playhead, and click Add to animate between keyframes.
              </p>
            ) : (
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {clipKeyframes.map((kf) => (
                  <div
                    key={kf.id}
                    className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-[#0d0f13] border border-[#262a34] text-[10.5px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedClipRange) {
                          onSeek(selectedClipRange.a + kf.t * selectedClipRange.d);
                        }
                      }}
                      className="text-left flex-1 text-[#f1f3f8] font-mono-num truncate cursor-pointer hover:text-[#ff9340]"
                    >
                      {(kf.t * 100).toFixed(0)}% · {kf.scale.toFixed(2)}x · {kf.rotation}° · {kf.opacity}%
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteKeyframe(kf.id)}
                      className="p-1 text-[#ff6b6b] hover:bg-[#2d1616] rounded cursor-pointer"
                      title="Delete keyframe"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* CapCut Camera Motion Presets */}
          <div className="pt-2 border-t border-[#262a34] space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#f1f3f8]">
              <Film className="w-3.5 h-3.5 text-[#2dd4bf]" />
              <span>Camera Motion Presets</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {MOTION_PRESETS.slice(0, 8).map(([id, label]) => {
                const active = selectedClip.fx === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onSnapshotUndo();
                      onUpdateVisualClip(selectedClip.id, { fx: id });
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-[10.5px] font-semibold text-left truncate inline-flex items-center gap-1 cursor-pointer ${
                      active
                        ? 'bg-[#2dd4bf]/15 border-[#2dd4bf] text-[#2dd4bf]'
                        : 'bg-[#191c22] border-[#262a34] text-[#f1f3f8] hover:border-[#3d4454]'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
