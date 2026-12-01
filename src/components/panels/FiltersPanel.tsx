import React, { useMemo, useState } from 'react';
import { Check, RotateCcw, Search, Sliders, Sparkles } from 'lucide-react';
import { COLOR_FILTERS, type ColorFilterDef } from '../../data/presets';
import type {
  MasterColorSettings,
  ProjectSettings,
  VisualClip,
} from '../../types/editor';

interface FiltersPanelProps {
  selectedClip: VisualClip | null;
  settings: ProjectSettings;
  previewImageUrl?: string;
  onUpdateClip: (clipId: string, patch: Partial<VisualClip>) => void;
  onUpdateSettings: (patch: Partial<ProjectSettings>) => void;
  onApplyGradeToAllClips?: (clip: VisualClip) => void;
}

type FilterCategory = 'All' | NonNullable<ColorFilterDef['category']>;

const FILTER_CATEGORIES: FilterCategory[] = [
  'All',
  'Cinematic',
  'Car & Night',
  'Film & Retro',
  'Mood & B&W',
  'Warm & Vivid',
];

const ZERO_GRADE: MasterColorSettings = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  vignette: 0,
  sharpen: 0,
  clarity: 0,
  denoise: 0,
  autoEnhance: false,
};

export const FiltersPanel: React.FC<FiltersPanelProps> = ({
  selectedClip,
  settings,
  previewImageUrl,
  onUpdateClip,
  onUpdateSettings,
  onApplyGradeToAllClips,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<FilterCategory>('All');
  const [scope, setScope] = useState<'clip' | 'master'>(
    selectedClip ? 'clip' : 'master'
  );

  const effectiveScope = selectedClip && scope === 'clip' ? 'clip' : 'master';
  const currentFilter =
    effectiveScope === 'clip' && selectedClip
      ? selectedClip.filter
      : settings.filter;
  const currentStrength =
    effectiveScope === 'clip' && selectedClip
      ? selectedClip.filterStrength
      : settings.filterStrength;

  const masterGrade: MasterColorSettings = settings.masterColor || ZERO_GRADE;
  const activeGrade = {
    brightness:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.brightness ?? 0
        : masterGrade.brightness,
    contrast:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.contrast ?? 0
        : masterGrade.contrast,
    saturation:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.saturation ?? 0
        : masterGrade.saturation,
    temperature:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.temperature ?? 0
        : masterGrade.temperature,
    tint:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.tint ?? 0
        : masterGrade.tint,
    highlights:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.highlights ?? 0
        : masterGrade.highlights,
    shadows:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.shadows ?? 0
        : masterGrade.shadows,
    vignette:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.vignette ?? 0
        : masterGrade.vignette,
    sharpen:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.sharpen ?? 0
        : masterGrade.sharpen,
    clarity:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.clarity ?? 0
        : masterGrade.clarity,
    denoise:
      effectiveScope === 'clip' && selectedClip
        ? selectedClip.denoise ?? 0
        : masterGrade.denoise,
    autoEnhance:
      effectiveScope === 'clip' && selectedClip
        ? Boolean(selectedClip.autoEnhance)
        : Boolean(masterGrade.autoEnhance),
  };

  const patchGrade = (patch: Partial<MasterColorSettings>) => {
    if (effectiveScope === 'clip' && selectedClip) {
      onUpdateClip(selectedClip.id, patch);
    } else {
      onUpdateSettings({
        masterColor: { ...masterGrade, ...patch },
      });
    }
  };

  const handleResetGrade = () => {
    if (effectiveScope === 'clip' && selectedClip) {
      onUpdateClip(selectedClip.id, {
        ...ZERO_GRADE,
        filter: 'inherit',
        filterStrength: 100,
      });
    } else {
      onUpdateSettings({
        filter: 'none',
        filterStrength: 100,
        masterColor: { ...ZERO_GRADE },
      });
    }
  };

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.entries(COLOR_FILTERS).filter(([, def]) => {
      if (category !== 'All' && def.category !== category) return false;
      if (q && !def.label.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [category, query]);

  const applyFilter = (key: string) => {
    if (effectiveScope === 'clip' && selectedClip) {
      onUpdateClip(selectedClip.id, { filter: key });
    } else {
      onUpdateSettings({ filter: key });
    }
  };

  const filterCount = Object.keys(COLOR_FILTERS).length;

  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-sm font-bold text-[#f1f3f8]">
          Filters, HD &amp; Color ({filterCount})
        </h4>
        <p className="text-[11px] text-[#8b93a5] mt-0.5">
          Apply LUT presets, HD clarity enhance, and manual color grading in preview &amp; export.
        </p>
      </div>

      {/* Scope toggle */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0d0f13] border border-[#262a34]">
        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => setScope('clip')}
          className={`py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-40 ${
            effectiveScope === 'clip'
              ? 'bg-[#21252e] text-[#ff9340]'
              : 'text-[#8b93a5]'
          }`}
        >
          Selected Clip
        </button>
        <button
          type="button"
          onClick={() => setScope('master')}
          className={`py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
            effectiveScope === 'master'
              ? 'bg-[#21252e] text-[#ff9340]'
              : 'text-[#8b93a5]'
          }`}
        >
          Master Look
        </button>
      </div>

      {/* HD / Auto Enhance Section */}
      <div className="p-2.5 rounded-xl bg-[#191c22] border border-[#262a34] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#f1f3f8]">
            <Sparkles className="w-3.5 h-3.5 text-[#2dd4bf]" />
            <span>HD / Enhance</span>
          </div>
          <button
            type="button"
            onClick={() =>
              patchGrade({
                autoEnhance: !activeGrade.autoEnhance,
                ...(activeGrade.autoEnhance
                  ? {}
                  : {
                      sharpen: Math.max(activeGrade.sharpen, 35),
                      clarity: Math.max(activeGrade.clarity, 30),
                      contrast: activeGrade.contrast || 8,
                      saturation: activeGrade.saturation || 10,
                    }),
              })
            }
            className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
              activeGrade.autoEnhance
                ? 'bg-[#2dd4bf]/20 border-[#2dd4bf] text-[#2dd4bf]'
                : 'bg-[#0d0f13] border-[#262a34] text-[#f1f3f8] hover:border-[#2dd4bf]/60'
            }`}
          >
            {activeGrade.autoEnhance ? '✓ Auto-Enhance ON' : 'Auto-Enhance HD'}
          </button>
        </div>

        {(
          [
            { key: 'sharpen', label: 'Sharpen', min: 0, max: 100 },
            { key: 'clarity', label: 'Clarity', min: 0, max: 100 },
            { key: 'denoise', label: 'Denoise', min: 0, max: 100 },
          ] as const
        ).map((item) => (
          <div key={item.key} className="space-y-0.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#8b93a5]">{item.label}</span>
              <span className="font-mono-num text-[#f1f3f8]">
                {activeGrade[item.key]}
              </span>
            </div>
            <input
              type="range"
              min={item.min}
              max={item.max}
              value={activeGrade[item.key]}
              onChange={(e) =>
                patchGrade({ [item.key]: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>
        ))}
      </div>

      {/* Filter Search & Category Pills */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[#8b93a5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search 34 filters (sunset, car show, noir...)"
          className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#f1f3f8] placeholder-[#8b93a5]"
        />
      </div>

      <div className="flex flex-wrap gap-1">
        {FILTER_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer ${
              category === cat
                ? 'bg-[#ff4d2e]/15 border-[#ff4d2e] text-[#ff9340]'
                : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5] hover:text-[#f1f3f8]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Strength slider */}
      <div className="p-2.5 rounded-xl bg-[#21252e]/60 border border-[#262a34] space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#8b93a5]">Filter Intensity</span>
          <span className="font-mono-num font-bold text-[#f1f3f8]">
            {currentStrength}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={currentStrength}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (effectiveScope === 'clip' && selectedClip) {
              onUpdateClip(selectedClip.id, { filterStrength: v });
            } else {
              onUpdateSettings({ filterStrength: v });
            }
          }}
          className="w-full"
        />
      </div>

      {effectiveScope === 'clip' && selectedClip && (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateClip(selectedClip.id, { filter: 'inherit' })}
            className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold truncate cursor-pointer ${
              selectedClip.filter === 'inherit'
                ? 'bg-[#ff4d2e]/15 border-[#ff4d2e] text-[#ff9340]'
                : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5]'
            }`}
          >
            Inherit Master
          </button>
          {onApplyGradeToAllClips && (
            <button
              type="button"
              onClick={() => onApplyGradeToAllClips(selectedClip)}
              className="py-1.5 px-2 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-[11px] font-semibold text-[#f1f3f8] truncate cursor-pointer"
            >
              Apply Grade to All
            </button>
          )}
        </div>
      )}

      {/* Visual Swatch Cards */}
      <div className="grid grid-cols-2 gap-1.5 max-h-60 overflow-y-auto pr-1">
        {entries.map(([key, def]) => {
          const active = currentFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => applyFilter(key)}
              className={`rounded-xl border overflow-hidden text-left transition-colors cursor-pointer ${
                active
                  ? 'border-[#ff9340] ring-1 ring-[#ff9340]'
                  : 'border-[#262a34] hover:border-[#383f4e]'
              }`}
            >
              <div className="h-12 w-full relative overflow-hidden bg-[#21252e]">
                {previewImageUrl ? (
                  <img
                    src={previewImageUrl}
                    alt={def.label}
                    className="w-full h-full object-cover"
                    style={{ filter: def.css === 'none' ? undefined : def.css }}
                  />
                ) : (
                  <div
                    className="w-full h-full"
                    style={{
                      background:
                        'linear-gradient(135deg, #d95d39 0%, #3d5a80 55%, #191c22 100%)',
                      filter: def.css === 'none' ? undefined : def.css,
                    }}
                  />
                )}
                {def.overlay && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background: `linear-gradient(135deg, ${def.overlay.c1}, ${def.overlay.c2})`,
                      opacity: Math.min(0.45, def.overlay.alpha),
                      mixBlendMode: 'soft-light',
                    }}
                  />
                )}
                {active && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#ff4d2e] grid place-items-center text-white">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
              <div className="px-2 py-1 bg-[#0d0f13] text-[10.5px] font-semibold text-[#f1f3f8] truncate">
                {def.label}
              </div>
            </button>
          );
        })}
      </div>

      {/* Manual Color Controls */}
      <div className="pt-2 border-t border-[#262a34] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#f1f3f8]">
            <Sliders className="w-3.5 h-3.5 text-[#ff9340]" />
            <span>Manual Color Grade</span>
          </div>
          <button
            type="button"
            onClick={handleResetGrade}
            className="text-[10.5px] text-[#8b93a5] hover:text-[#ff9340] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>

        <div className="p-2.5 rounded-xl bg-[#191c22] border border-[#262a34] space-y-2">
          {(
            [
              { key: 'brightness', label: 'Brightness', min: -100, max: 100 },
              { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
              { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
              {
                key: 'temperature',
                label: 'Temperature',
                min: -100,
                max: 100,
                grad: 'linear-gradient(90deg, #38bdf8, #8b93a5, #ff9340)',
              },
              {
                key: 'tint',
                label: 'Tint',
                min: -100,
                max: 100,
                grad: 'linear-gradient(90deg, #4ade80, #8b93a5, #e879f9)',
              },
              { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
              { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
              { key: 'vignette', label: 'Vignette', min: 0, max: 100 },
            ] as Array<{
              key: keyof MasterColorSettings;
              label: string;
              min: number;
              max: number;
              grad?: string;
            }>
          ).map((ctrl) => {
            const val = Number(activeGrade[ctrl.key] || 0);
            return (
              <div key={ctrl.key} className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#8b93a5]">{ctrl.label}</span>
                  <span className="font-mono-num text-[#f1f3f8]">
                    {ctrl.min < 0 && val > 0 ? `+${val}` : val}
                  </span>
                </div>
                <input
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  value={val}
                  onChange={(e) =>
                    patchGrade({ [ctrl.key]: Number(e.target.value) })
                  }
                  style={ctrl.grad ? { background: ctrl.grad } : undefined}
                  className={
                    ctrl.grad ? 'w-full rs-slider-gradient' : 'w-full'
                  }
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
