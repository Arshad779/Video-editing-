import React, { useState } from 'react';
import {
  Activity,
  CarFront,
  Clapperboard,
  Gauge,
  ImagePlus,
  Plus,
  Scissors,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  VolumeX,
} from 'lucide-react';
import type {
  CarSpecConfig,
  IntroOutroTemplateId,
  ProjectSettings,
  SpeedometerConfig,
  VisualClip,
} from '../../types/editor';

interface CarStudioPanelProps {
  settings: ProjectSettings;
  selectedClip: VisualClip | null;
  beatCount: number;
  hasAnyAudio: boolean;
  onUpdateSettings: (patch: Partial<ProjectSettings>) => void;
  onUpdateVisualClip: (id: string, patch: Partial<VisualClip>) => void;
  onAddCarSpecCard: (cfg: CarSpecConfig) => void;
  onAddSpeedometer: (cfg: SpeedometerConfig) => void;
  onAddCarTitle: (style: 'bold' | 'metallic' | 'neon', text: string) => void;
  onDetectBeats: (sensitivity: number) => void;
  onApplyPunchZoomOnBeats: () => void;
  onSplitClipsOnBeats: () => void;
  onRemoveSilenceVoice: () => void;
  onAutoReframeShorts: () => void;
  onSnapshotUndo: () => void;
}

export const CarStudioPanel: React.FC<CarStudioPanelProps> = ({
  settings,
  selectedClip,
  beatCount,
  hasAnyAudio,
  onUpdateSettings,
  onUpdateVisualClip,
  onAddCarSpecCard,
  onAddSpeedometer,
  onAddCarTitle,
  onDetectBeats,
  onApplyPunchZoomOnBeats,
  onSplitClipsOnBeats,
  onRemoveSilenceVoice,
  onAutoReframeShorts,
  onSnapshotUndo,
}) => {
  const [specCfg, setSpecCfg] = useState<CarSpecConfig>({
    carName: 'Porsche 911 GT3 RS',
    horsepower: '518 HP',
    zeroToHundred: '3.2s',
    topSpeed: '296 KM/H',
    accentColor: '#ff4d2e',
    cardStyle: 'sport',
  });

  const [speedoCfg, setSpeedoCfg] = useState<SpeedometerConfig>({
    maxSpeed: 340,
    targetSpeed: 298,
    unit: 'KM/H',
    maxRpm: 9000,
    accentColor: '#ff4d2e',
    dialStyle: 'analog',
  });

  const [beatSens, setBeatSens] = useState(55);
  const [titleText, setTitleText] = useState('TWIN-TURBO V8');

  const introCfg = settings.introOutro?.intro || {
    enabled: false,
    template: 'channelIntro' as IntroOutroTemplateId,
    dur: 2.5,
    title: 'APEX AUTO GARAGE',
    subtitle: '4K SUPERCAR REVIEWS',
    accentColor: '#ff4d2e',
    bgColor: '#0b0c10',
  };

  const outroCfg = settings.introOutro?.outro || {
    enabled: false,
    template: 'subscribeOutro' as IntroOutroTemplateId,
    dur: 3.0,
    title: 'SUBSCRIBE FOR MORE',
    subtitle: 'NEW CAR BUILDS EVERY WEEK',
    accentColor: '#ff4d2e',
    bgColor: '#0b0c10',
  };

  const updateIntroOutro = (
    which: 'intro' | 'outro',
    patch: Partial<typeof introCfg>
  ) => {
    onSnapshotUndo();
    onUpdateSettings({
      introOutro: {
        intro: which === 'intro' ? { ...introCfg, ...patch } : introCfg,
        outro: which === 'outro' ? { ...outroCfg, ...patch } : outroCfg,
      },
    });
  };

  const handleLogoUpload = (which: 'intro' | 'outro', file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateIntroOutro(which, { logoDataUrl: reader.result, enabled: true });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-[#f1f3f8]">Car Studio Tools</h4>
        <span className="text-[10px] text-[#ff9340] font-semibold">Auto &amp; Motion</span>
      </div>

      {/* Beat Sync & Silence Removal */}
      <div className="p-2.5 rounded-xl bg-[#0d0f13] border border-[#262a34] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#f1f3f8] inline-flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-[#2dd4bf]" />
            <span>Beat Sync &amp; Audio Cleanup</span>
          </span>
          <span className="text-[10px] font-mono-num text-[#8b93a5]">
            {beatCount} beats
          </span>
        </div>

        <label className="flex flex-col gap-1 text-[10.5px] text-[#8b93a5]">
          <span>Peak Sensitivity ({beatSens}%)</span>
          <input
            type="range"
            min={15}
            max={95}
            value={beatSens}
            onChange={(e) => setBeatSens(Number(e.target.value))}
          />
        </label>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!hasAnyAudio}
            onClick={() => onDetectBeats(beatSens / 100)}
            className="px-2 py-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#303644] text-[11px] font-semibold text-[#f1f3f8] disabled:opacity-45 cursor-pointer inline-flex items-center justify-center gap-1"
          >
            <Activity className="w-3 h-3 text-[#2dd4bf]" />
            <span>Detect Beats</span>
          </button>

          <button
            type="button"
            onClick={onApplyPunchZoomOnBeats}
            className="px-2 py-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#303644] text-[11px] font-semibold text-[#f1f3f8] cursor-pointer inline-flex items-center justify-center gap-1"
          >
            <Sparkles className="w-3 h-3 text-[#ff9340]" />
            <span>Punch Zooms</span>
          </button>

          <button
            type="button"
            disabled={beatCount === 0}
            onClick={onSplitClipsOnBeats}
            className="px-2 py-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#303644] text-[11px] font-semibold text-[#f1f3f8] disabled:opacity-45 cursor-pointer inline-flex items-center justify-center gap-1"
          >
            <Scissors className="w-3 h-3 text-[#ff4d2e]" />
            <span>Cut on Beats</span>
          </button>

          <button
            type="button"
            onClick={onRemoveSilenceVoice}
            className="px-2 py-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#303644] text-[11px] font-semibold text-[#f1f3f8] cursor-pointer inline-flex items-center justify-center gap-1"
          >
            <VolumeX className="w-3 h-3 text-[#ffd06b]" />
            <span>Remove Silence</span>
          </button>
        </div>
      </div>

      {/* Auto-Reframe 16:9 -> 9:16 + Stabilization */}
      <div className="p-2.5 rounded-xl bg-[#0d0f13] border border-[#262a34] space-y-2">
        <div className="text-xs font-bold text-[#f1f3f8] inline-flex items-center gap-1.5">
          <Smartphone className="w-3.5 h-3.5 text-[#ff9340]" />
          <span>Framing &amp; Stabilization</span>
        </div>

        <button
          type="button"
          onClick={onAutoReframeShorts}
          className="w-full py-2 px-3 rounded-lg bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] hover:brightness-110 text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Auto-Reframe 16:9 → 9:16 (Follow Subject)</span>
        </button>

        {selectedClip ? (
          <label className="flex flex-col gap-1 text-[10.5px] text-[#8b93a5]">
            <span className="inline-flex items-center gap-1 text-[#f1f3f8]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#6ce69c]" />
              <span>Stabilize &quot;{selectedClip.name}&quot; ({selectedClip.stabilize || 0}%)</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={selectedClip.stabilize || 0}
              onChange={(e) =>
                onUpdateVisualClip(selectedClip.id, {
                  stabilize: Number(e.target.value),
                })
              }
            />
          </label>
        ) : (
          <p className="text-[10.5px] text-[#8b93a5]">
            Select any clip to adjust optical stabilization damping.
          </p>
        )}
      </div>

      {/* Animated Car Spec Card */}
      <div className="p-2.5 rounded-xl bg-[#0d0f13] border border-[#262a34] space-y-2">
        <div className="text-xs font-bold text-[#f1f3f8] inline-flex items-center gap-1.5">
          <CarFront className="w-3.5 h-3.5 text-[#ff4d2e]" />
          <span>Car Spec Card (Lower-Third)</span>
        </div>

        <input
          type="text"
          value={specCfg.carName}
          onChange={(e) => setSpecCfg({ ...specCfg, carName: e.target.value })}
          placeholder="Model Name"
          className="w-full bg-[#191c22] border border-[#262a34] rounded-lg px-2 py-1 text-xs text-[#f1f3f8]"
        />

        <div className="grid grid-cols-3 gap-1.5">
          <input
            type="text"
            value={specCfg.horsepower}
            onChange={(e) => setSpecCfg({ ...specCfg, horsepower: e.target.value })}
            placeholder="HP"
            className="bg-[#191c22] border border-[#262a34] rounded-lg px-2 py-1 text-xs text-[#f1f3f8]"
          />
          <input
            type="text"
            value={specCfg.zeroToHundred}
            onChange={(e) => setSpecCfg({ ...specCfg, zeroToHundred: e.target.value })}
            placeholder="0-100"
            className="bg-[#191c22] border border-[#262a34] rounded-lg px-2 py-1 text-xs text-[#f1f3f8]"
          />
          <input
            type="text"
            value={specCfg.topSpeed}
            onChange={(e) => setSpecCfg({ ...specCfg, topSpeed: e.target.value })}
            placeholder="Top Speed"
            className="bg-[#191c22] border border-[#262a34] rounded-lg px-2 py-1 text-xs text-[#f1f3f8]"
          />
        </div>

        <div className="grid grid-cols-[1fr_auto] gap-1.5 items-center">
          <select
            value={specCfg.cardStyle}
            onChange={(e) =>
              setSpecCfg({
                ...specCfg,
                cardStyle: e.target.value as CarSpecConfig['cardStyle'],
              })
            }
            className="bg-[#191c22] border border-[#262a34] rounded-lg px-2 py-1 text-xs text-[#f1f3f8]"
          >
            <option value="sport">Motorsport Carbon</option>
            <option value="luxury">Luxury Gold Trim</option>
            <option value="neon">Midnight Neon</option>
          </select>
          <input
            type="color"
            value={specCfg.accentColor}
            onChange={(e) => setSpecCfg({ ...specCfg, accentColor: e.target.value })}
            className="w-9 h-7 rounded border border-[#262a34] bg-[#191c22] cursor-pointer"
          />
        </div>

        <button
          type="button"
          onClick={() => onAddCarSpecCard(specCfg)}
          className="w-full py-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#ff4d2e]/60 text-xs font-bold text-[#ff9340] inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Spec Card to Timeline</span>
        </button>
      </div>

      {/* Animated Speedometer / RPM Overlay */}
      <div className="p-2.5 rounded-xl bg-[#0d0f13] border border-[#262a34] space-y-2">
        <div className="text-xs font-bold text-[#f1f3f8] inline-flex items-center gap-1.5">
          <Gauge className="w-3.5 h-3.5 text-[#5ce1e6]" />
          <span>Speedometer &amp; Top Speed Counter</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[10.5px] text-[#8b93a5]">
          <label>
            Target Speed
            <input
              type="number"
              min={20}
              max={500}
              value={speedoCfg.targetSpeed}
              onChange={(e) =>
                setSpeedoCfg({
                  ...speedoCfg,
                  targetSpeed: Number(e.target.value) || 200,
                })
              }
              className="w-full bg-[#191c22] border border-[#262a34] rounded px-2 py-1 text-xs text-[#f1f3f8] font-mono-num"
            />
          </label>
          <label>
            Dial Max
            <input
              type="number"
              min={100}
              max={550}
              value={speedoCfg.maxSpeed}
              onChange={(e) =>
                setSpeedoCfg({
                  ...speedoCfg,
                  maxSpeed: Number(e.target.value) || 340,
                })
              }
              className="w-full bg-[#191c22] border border-[#262a34] rounded px-2 py-1 text-xs text-[#f1f3f8] font-mono-num"
            />
          </label>
          <select
            value={speedoCfg.dialStyle}
            onChange={(e) =>
              setSpeedoCfg({
                ...speedoCfg,
                dialStyle: e.target.value as 'analog' | 'digital',
              })
            }
            className="bg-[#191c22] border border-[#262a34] rounded px-2 py-1 text-xs text-[#f1f3f8]"
          >
            <option value="analog">Analog RPM Arc</option>
            <option value="digital">Digital Telemetry</option>
          </select>
          <select
            value={speedoCfg.unit}
            onChange={(e) =>
              setSpeedoCfg({
                ...speedoCfg,
                unit: e.target.value as 'KM/H' | 'MPH',
              })
            }
            className="bg-[#191c22] border border-[#262a34] rounded px-2 py-1 text-xs text-[#f1f3f8]"
          >
            <option value="KM/H">KM/H</option>
            <option value="MPH">MPH</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => onAddSpeedometer(speedoCfg)}
          className="w-full py-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#5ce1e6]/60 text-xs font-bold text-[#5ce1e6] inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Speedometer Overlay</span>
        </button>
      </div>

      {/* Car Title Presets */}
      <div className="p-2.5 rounded-xl bg-[#0d0f13] border border-[#262a34] space-y-2">
        <div className="text-xs font-bold text-[#f1f3f8]">
          Quick Car Title Styles
        </div>
        <input
          type="text"
          value={titleText}
          onChange={(e) => setTitleText(e.target.value)}
          className="w-full bg-[#191c22] border border-[#262a34] rounded px-2 py-1 text-xs text-[#f1f3f8]"
        />
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onAddCarTitle('bold', titleText)}
            className="py-1.5 rounded-lg bg-[#21252e] border border-[#262a34] text-[11px] font-black text-white cursor-pointer"
          >
            BOLD
          </button>
          <button
            type="button"
            onClick={() => onAddCarTitle('metallic', titleText)}
            className="py-1.5 rounded-lg bg-gradient-to-b from-slate-200 to-slate-500 text-[11px] font-black text-slate-950 cursor-pointer"
          >
            METALLIC
          </button>
          <button
            type="button"
            onClick={() => onAddCarTitle('neon', titleText)}
            className="py-1.5 rounded-lg bg-[#0d1924] border border-[#00e5ff] text-[11px] font-black text-[#00e5ff] cursor-pointer"
          >
            NEON
          </button>
        </div>
      </div>

      {/* Intro & Outro Channel Templates */}
      <div className="p-2.5 rounded-xl bg-[#0d0f13] border border-[#262a34] space-y-2.5">
        <div className="text-xs font-bold text-[#f1f3f8] inline-flex items-center gap-1.5">
          <Clapperboard className="w-3.5 h-3.5 text-[#ffd06b]" />
          <span>Intro &amp; Outro Templates</span>
        </div>

        {/* INTRO CONFIG */}
        <div className="p-2 rounded-lg bg-[#14161b] border border-[#262a34] space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#f1f3f8] cursor-pointer">
              <input
                type="checkbox"
                checked={introCfg.enabled}
                onChange={(e) => updateIntroOutro('intro', { enabled: e.target.checked })}
                className="accent-[#ff4d2e]"
              />
              <span>Intro Reveal ({introCfg.dur.toFixed(1)}s)</span>
            </label>
            <select
              value={introCfg.template}
              onChange={(e) =>
                updateIntroOutro('intro', {
                  template: e.target.value as IntroOutroTemplateId,
                  enabled: true,
                })
              }
              className="bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-[11px] text-[#f1f3f8]"
            >
              <option value="channelIntro">Channel Intro</option>
              <option value="logoReveal">Logo Reveal</option>
            </select>
          </div>
          <input
            type="text"
            value={introCfg.title}
            onChange={(e) => updateIntroOutro('intro', { title: e.target.value })}
            placeholder="Channel Name"
            className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-2 py-1 text-xs text-[#f1f3f8]"
          />
          <div className="grid grid-cols-[1fr_auto_auto] gap-1.5 items-center">
            <input
              type="text"
              value={introCfg.subtitle}
              onChange={(e) => updateIntroOutro('intro', { subtitle: e.target.value })}
              placeholder="Subtitle / Tagline"
              className="bg-[#0d0f13] border border-[#262a34] rounded px-2 py-1 text-[11px] text-[#f1f3f8]"
            />
            <input
              type="color"
              value={introCfg.accentColor}
              onChange={(e) => updateIntroOutro('intro', { accentColor: e.target.value })}
              className="w-7 h-7 rounded border border-[#262a34] bg-[#0d0f13] cursor-pointer"
              title="Intro Accent Color"
            />
            <label className="px-2 py-1 rounded bg-[#21252e] border border-[#303644] text-[10.5px] font-semibold text-[#f1f3f8] inline-flex items-center gap-1 cursor-pointer">
              <ImagePlus className="w-3 h-3 text-[#ff9340]" />
              <span>Logo</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogoUpload('intro', f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {introCfg.logoDataUrl && (
            <button
              type="button"
              onClick={() => updateIntroOutro('intro', { logoDataUrl: undefined })}
              className="text-[10px] text-[#ff6b6b] inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Remove uploaded intro logo
            </button>
          )}
        </div>

        {/* OUTRO CONFIG */}
        <div className="p-2 rounded-lg bg-[#14161b] border border-[#262a34] space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#f1f3f8] cursor-pointer">
              <input
                type="checkbox"
                checked={outroCfg.enabled}
                onChange={(e) => updateIntroOutro('outro', { enabled: e.target.checked })}
                className="accent-[#ff4d2e]"
              />
              <span>Subscribe Outro ({outroCfg.dur.toFixed(1)}s)</span>
            </label>
            <select
              value={outroCfg.template}
              onChange={(e) =>
                updateIntroOutro('outro', {
                  template: e.target.value as IntroOutroTemplateId,
                  enabled: true,
                })
              }
              className="bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-[11px] text-[#f1f3f8]"
            >
              <option value="subscribeOutro">Subscribe Outro</option>
              <option value="logoReveal">Logo Reveal</option>
            </select>
          </div>
          <input
            type="text"
            value={outroCfg.title}
            onChange={(e) => updateIntroOutro('outro', { title: e.target.value })}
            placeholder="Outro Title"
            className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-2 py-1 text-xs text-[#f1f3f8]"
          />
          <div className="grid grid-cols-[1fr_auto_auto] gap-1.5 items-center">
            <input
              type="text"
              value={outroCfg.subtitle}
              onChange={(e) => updateIntroOutro('outro', { subtitle: e.target.value })}
              placeholder="Subtitle"
              className="bg-[#0d0f13] border border-[#262a34] rounded px-2 py-1 text-[11px] text-[#f1f3f8]"
            />
            <input
              type="color"
              value={outroCfg.accentColor}
              onChange={(e) => updateIntroOutro('outro', { accentColor: e.target.value })}
              className="w-7 h-7 rounded border border-[#262a34] bg-[#0d0f13] cursor-pointer"
              title="Outro Accent Color"
            />
            <label className="px-2 py-1 rounded bg-[#21252e] border border-[#303644] text-[10.5px] font-semibold text-[#f1f3f8] inline-flex items-center gap-1 cursor-pointer">
              <ImagePlus className="w-3 h-3 text-[#ff9340]" />
              <span>Logo</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogoUpload('outro', f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
