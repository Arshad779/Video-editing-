import React, { useState } from 'react';
import { Check, Search, Sparkles, Trash2 } from 'lucide-react';
import { CLIP_EFFECTS_LIBRARY } from '../../data/presets';
import type {
  ClipEffectId,
  ProjectSettings,
  VisualClip,
} from '../../types/editor';

interface EffectsPanelProps {
  selectedClip: VisualClip | null;
  settings: ProjectSettings;
  previewImageUrl?: string;
  onUpdateClip: (clipId: string, patch: Partial<VisualClip>) => void;
  onApplyEffectsToAll: (clip: VisualClip) => void;
  onUpdateSettings: (patch: Partial<ProjectSettings>) => void;
}

const EFFECT_PREVIEW_STYLE: Record<ClipEffectId, { bg: string; filter?: string }> = {
  blur: { bg: 'radial-gradient(circle, #334155 0%, #0f172a 100%)', filter: 'blur(3px)' },
  glitch: { bg: 'linear-gradient(135deg, #2a0a2e 0%, #091d2b 100%)', filter: 'contrast(1.35) saturate(1.8)' },
  motionBlur: { bg: 'linear-gradient(90deg, #21252e 0%, #3d5a80 50%, #21252e 100%)', filter: 'blur(2px)' },
  lensBlur: { bg: 'radial-gradient(circle, #334155 0%, #0d0f13 100%)', filter: 'blur(3px)' },
  rgbSplit: { bg: 'linear-gradient(90deg, #ff2b4e 0%, #191c22 50%, #00e5ff 100%)', filter: 'saturate(1.6)' },
  chromaticAberration: { bg: 'linear-gradient(120deg, #ff3355 0%, #181c24 50%, #38bdf8 100%)', filter: 'contrast(1.2)' },
  vhs: { bg: 'repeating-linear-gradient(180deg, #1a1f29 0px, #1a1f29 2px, #2b1a24 4px)', filter: 'saturate(1.3)' },
  glow: { bg: 'radial-gradient(circle, #ffb86c 0%, #1a2130 75%)', filter: 'brightness(1.25)' },
  lightLeak: { bg: 'radial-gradient(circle at 20% 25%, #ff9340 0%, #ff4d2e 35%, #191c22 75%)' },
  lightStreaks: { bg: 'linear-gradient(105deg, #0b0c10 15%, #ff4d2e 45%, #ff9340 55%, #0b0c10 85%)' },
  fireOverlay: { bg: 'radial-gradient(circle at 50% 85%, #ffe14d 0%, #ff4d2e 42%, #191c22 85%)' },
  smokeOverlay: { bg: 'radial-gradient(circle at 50% 70%, #94a3b8 0%, #334155 45%, #0d0f13 90%)' },
  flash: { bg: 'radial-gradient(circle, #ffffff 0%, #ff9340 40%, #191c22 85%)' },
  cameraShake: { bg: 'linear-gradient(135deg, #223042 0%, #10161f 100%)' },
  slowZoom: { bg: 'radial-gradient(circle, #38bdf8 0%, #111827 80%)' },
  dynamicZoom: { bg: 'radial-gradient(circle, #ff4d2e 0%, #111827 80%)' },
  smoothPan: { bg: 'linear-gradient(90deg, #1e293b 0%, #64748b 50%, #1e293b 100%)' },
  vintageRetro: { bg: 'linear-gradient(135deg, #5c3d24 0%, #20160f 100%)', filter: 'sepia(0.75)' },
  filmGrain: { bg: 'linear-gradient(135deg, #374151 0%, #111827 100%)', filter: 'contrast(1.2)' },
  vignette: { bg: 'radial-gradient(circle, #475569 0%, #05070a 85%)' },
};

export const EffectsPanel: React.FC<EffectsPanelProps> = ({
  selectedClip,
  settings,
  previewImageUrl,
  onUpdateClip,
  onApplyEffectsToAll,
  onUpdateSettings,
}) => {
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<string>('All');

  const categories = ['All', 'Glow & Light', 'Motion & Lens', 'Glitch & Retro', 'Atmosphere'];

  const toggleClipEffect = (effectId: ClipEffectId) => {
    if (!selectedClip) return;
    const meta = CLIP_EFFECTS_LIBRARY.find((e) => e.id === effectId)!;
    const exists = selectedClip.effects.find((e) => e.id === effectId);
    if (exists) {
      onUpdateClip(selectedClip.id, {
        effects: selectedClip.effects.filter((e) => e.id !== effectId),
      });
    } else {
      onUpdateClip(selectedClip.id, {
        effects: [
          ...selectedClip.effects,
          {
            id: effectId,
            strength: meta.defaultStrength,
            duration: meta.defaultDuration,
            enabled: true,
          },
        ],
      });
    }
  };

  const updateClipEffect = (
    effectId: ClipEffectId,
    patch: { strength?: number; duration?: number; enabled?: boolean }
  ) => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, {
      effects: selectedClip.effects.map((e) =>
        e.id === effectId ? { ...e, ...patch } : e
      ),
    });
  };

  const visibleEffects = CLIP_EFFECTS_LIBRARY.filter((ef) => {
    const matchCat = catFilter === 'All' || ef.category === catFilter;
    const matchQ =
      ef.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      ef.description.toLowerCase().includes(query.trim().toLowerCase());
    return matchCat && matchQ;
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-[#f1f3f8]">Effects</h4>
        {selectedClip && selectedClip.effects.length > 0 && (
          <button
            type="button"
            onClick={() => onApplyEffectsToAll(selectedClip)}
            className="text-[11px] text-[#8b93a5] hover:text-[#f1f3f8] underline cursor-pointer shrink-0"
          >
            Apply to all
          </button>
        )}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[#8b93a5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search video effects"
          className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#f1f3f8] placeholder-[#8b93a5]"
        />
      </div>

      {/* Category Filter */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatFilter(cat)}
            className={`px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              catFilter === cat
                ? 'bg-[#ff4d2e]/15 text-[#ff9340] border border-[#ff4d2e]/50'
                : 'bg-[#21252e] text-[#8b93a5] border border-[#262a34] hover:text-[#f1f3f8]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {!selectedClip && (
        <div className="p-2 rounded-lg bg-[#21252e]/60 border border-[#262a34] text-[11px] text-[#8b93a5]">
          Select a clip on the timeline to apply per-clip effects.
        </div>
      )}

      {/* Visual Effect Thumbnail Grid matching CapCut screenshot */}
      <div className="grid grid-cols-2 gap-1.5">
        {visibleEffects.map((ef) => {
          const active = selectedClip?.effects.some(
            (x) => x.id === ef.id && x.enabled
          );
          const vis = EFFECT_PREVIEW_STYLE[ef.id];
          return (
            <button
              key={ef.id}
              type="button"
              disabled={!selectedClip}
              onClick={() => toggleClipEffect(ef.id)}
              title={ef.description}
              className={`rounded-xl border overflow-hidden text-left transition-colors cursor-pointer disabled:opacity-45 ${
                active
                  ? 'border-[#ff9340] ring-1 ring-[#ff9340]'
                  : 'border-[#262a34] hover:border-[#383f4e]'
              }`}
            >
              <div
                className="h-12 w-full relative overflow-hidden"
                style={{ background: vis?.bg || '#191c22' }}
              >
                {previewImageUrl && (
                  <img
                    src={previewImageUrl}
                    alt={ef.name}
                    className="w-full h-full object-cover opacity-80"
                    style={{ filter: vis?.filter }}
                  />
                )}
                {active ? (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#ff4d2e] grid place-items-center text-white">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                ) : (
                  <Sparkles className="w-3 h-3 text-white/75 absolute top-1.5 right-1.5 drop-shadow" />
                )}
              </div>
              <div className="px-2 py-1 bg-[#0d0f13] text-[11px] font-semibold text-[#f1f3f8] truncate">
                {ef.name}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Per-Clip Effect Strength & Duration Sliders */}
      {selectedClip && selectedClip.effects.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-[#262a34]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#ff9340]">
            Active on {selectedClip.name.slice(0, 20)}
          </div>
          {selectedClip.effects.map((ef) => {
            const meta = CLIP_EFFECTS_LIBRARY.find((m) => m.id === ef.id);
            return (
              <div
                key={ef.id}
                className="p-2 rounded-lg bg-[#0d0f13] border border-[#262a34] space-y-1"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#f1f3f8]">
                    {meta?.name || ef.id}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleClipEffect(ef.id)}
                    className="text-[#ff6b6b] hover:text-white cursor-pointer"
                    title="Remove effect"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[10px] text-[#8b93a5]">
                    Strength ({ef.strength}%)
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={ef.strength}
                      onChange={(e) =>
                        updateClipEffect(ef.id, {
                          strength: Number(e.target.value),
                        })
                      }
                      className="w-full"
                    />
                  </label>
                  <label className="text-[10px] text-[#8b93a5]">
                    Duration (s, 0=full)
                    <input
                      type="number"
                      min={0}
                      max={15}
                      step={0.05}
                      value={ef.duration}
                      onChange={(e) =>
                        updateClipEffect(ef.id, {
                          duration: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full bg-[#191c22] border border-[#262a34] rounded px-1.5 py-0.5 text-xs text-[#f1f3f8] font-mono-num"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Global Cut Options */}
      <div className="pt-2 border-t border-[#262a34] space-y-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#8b93a5]">
          Master Overlay &amp; Watermark
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ['vignette', 'Master vignette'],
              ['bars', 'Cinema 2.39:1 bars'],
              ['glow', 'Global glow'],
              ['grain', 'Global grain'],
              ['shake', 'Cut shake'],
              ['flash', 'Cut flash'],
              ['glitch', 'Cut glitch'],
              ['rgb', 'Cut RGB split'],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-1.5 text-[11px] text-[#f1f3f8] cursor-pointer"
            >
              <input
                type="checkbox"
                checked={settings.globalEffects[key]}
                onChange={(e) =>
                  onUpdateSettings({
                    globalEffects: {
                      ...settings.globalEffects,
                      [key]: e.target.checked,
                    },
                  })
                }
                className="accent-[#ff4d2e]"
              />
              <span className="truncate">{label}</span>
            </label>
          ))}
        </div>

        <input
          type="text"
          value={settings.watermark}
          onChange={(e) => onUpdateSettings({ watermark: e.target.value })}
          placeholder="Channel corner watermark (optional)"
          className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg px-2.5 py-1.5 text-xs text-[#f1f3f8]"
        />
      </div>
    </div>
  );
};
