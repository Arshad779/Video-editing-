import React, { useState } from 'react';
import {
  Activity,
  AudioWaveform,
  Music2,
  Plus,
  Scissors,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SOUND_EFFECTS_META } from '../../data/presets';
import type { AudioClip, ProjectSettings } from '../../types/editor';
import { buildBuiltinSfxFile, type BuiltinSfxId } from '../../utils/sfxGenerator';

interface AudioPanelProps {
  audioClips: AudioClip[];
  selectedAudioId: string | null;
  currentTime: number;
  beatCount: number;
  settings: ProjectSettings;
  onImportAudio: (files: File[], track: 0 | 1 | 2) => void;
  onSelectAudio: (id: string) => void;
  onUpdateAudioClip: (id: string, patch: Partial<AudioClip>) => void;
  onSplitAudioClip: (id: string) => void;
  onDeleteAudioClip: (id: string) => void;
  onDetectBeats: (sensitivity?: number) => void;
  onRemoveSilenceVoice: () => void;
  onUpdateSettings: (patch: Partial<ProjectSettings>) => void;
}

export const AudioPanel: React.FC<AudioPanelProps> = ({
  audioClips,
  selectedAudioId,
  currentTime,
  beatCount,
  settings,
  onImportAudio,
  onSelectAudio,
  onUpdateAudioClip,
  onSplitAudioClip,
  onDeleteAudioClip,
  onDetectBeats,
  onRemoveSilenceVoice,
  onUpdateSettings,
}) => {
  const [subTab, setSubTab] = useState<'music' | 'sfx'>('music');
  const [addingSfxId, setAddingSfxId] = useState<string | null>(null);

  const updateTrack = (
    idx: 0 | 1 | 2,
    patch: Partial<ProjectSettings['audioTracks'][0]>
  ) => {
    const next = [...settings.audioTracks] as ProjectSettings['audioTracks'];
    next[idx] = { ...next[idx], ...patch };
    onUpdateSettings({ audioTracks: next });
  };

  const trackMeta: Array<{ idx: 0 | 1 | 2; title: string; color: string }> = [
    { idx: 0, title: 'A1 Voice / Narration', color: 'text-[#6ce69c]' },
    { idx: 1, title: 'A2 Music / Backing', color: 'text-[#ffd06b]' },
    { idx: 2, title: 'A3 SFX / Extra', color: 'text-[#5ce1e6]' },
  ];

  const handleAddBuiltinSfx = (sfxId: BuiltinSfxId) => {
    setAddingSfxId(sfxId);
    try {
      const file = buildBuiltinSfxFile(sfxId);
      onImportAudio([file], 2);
    } finally {
      window.setTimeout(() => setAddingSfxId(null), 250);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-[#f1f3f8]">Audio</h4>
        <span className="text-[10px] text-[#8b93a5]">Voice · Music · SFX</span>
      </div>

      {/* Top Two-Tile Segmented Launcher matching screenshot */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setSubTab('music')}
          className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'music'
              ? 'bg-[#21252e] border-[#ff9340] text-[#f1f3f8]'
              : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5] hover:text-[#f1f3f8]'
          }`}
        >
          <Music2 className="w-5 h-5 text-[#ffd06b]" />
          <span className="text-xs font-semibold">Music</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('sfx')}
          className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'sfx'
              ? 'bg-[#21252e] border-[#ff9340] text-[#f1f3f8]'
              : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5] hover:text-[#f1f3f8]'
          }`}
        >
          <AudioWaveform className="w-5 h-5 text-[#5ce1e6]" />
          <span className="text-xs font-semibold">Sound Effects</span>
        </button>
      </div>

      {/* Add Audio Files */}
      <div className="grid grid-cols-3 gap-1.5">
        {trackMeta.map((t) => (
          <label
            key={t.idx}
            className="px-2 py-2 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-[11px] font-semibold text-[#f1f3f8] inline-flex items-center justify-center gap-1 cursor-pointer text-center"
          >
            <Plus className="w-3 h-3 text-[#ff9340]" />
            <span>{t.title.split(' ')[1]}</span>
            <input
              type="file"
              accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  onImportAudio(Array.from(e.target.files), t.idx);
                  e.target.value = '';
                }
              }}
            />
          </label>
        ))}
      </div>

      {/* Built-in Sound Effects Pad (when Sound Effects sub-tab active) */}
      {subTab === 'sfx' && (
        <div className="p-2.5 rounded-xl bg-[#0d0f13] border border-[#262a34] space-y-2">
          <div className="flex items-center justify-between">
            <h5 className="text-[10px] font-bold uppercase tracking-wider text-[#5ce1e6]">
              Instant Automotive &amp; Transition SFX
            </h5>
            <span className="text-[10px] text-[#8b93a5]">Adds to A3</span>
          </div>
          <div className="space-y-1.5">
            {SOUND_EFFECTS_META.map((fx) => (
              <div
                key={fx.id}
                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#191c22] border border-[#262a34]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#f1f3f8] truncate">
                    {fx.name}
                  </div>
                  <div className="text-[10px] text-[#8b93a5] font-mono-num">
                    {fx.tag} · {fx.durationLabel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleAddBuiltinSfx(fx.id)}
                  className="px-2.5 py-1 rounded-md bg-[#ff4d2e]/15 hover:bg-[#ff4d2e] border border-[#ff4d2e]/50 text-[11px] font-bold text-[#ff9340] hover:text-white inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>{addingSfxId === fx.id ? 'Added' : 'Add'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Master Track Mixer */}
      <div className="p-2.5 rounded-xl bg-[#21252e]/60 border border-[#262a34] space-y-2">
        <h5 className="text-[10px] font-bold uppercase tracking-wider text-[#8b93a5]">
          Track Mixer &amp; Ducking
        </h5>

        {trackMeta.map((t) => {
          const tr = settings.audioTracks[t.idx];
          return (
            <div key={t.idx} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className={`font-semibold text-[11px] ${t.color}`}>
                  {t.title}
                </span>
                <div className="flex items-center gap-1">
                  <span className="font-mono-num text-[10px] text-[#8b93a5]">
                    {tr.volume}%
                  </span>
                  <button
                    type="button"
                    onClick={() => updateTrack(t.idx, { muted: !tr.muted })}
                    className={`p-1 rounded border cursor-pointer ${
                      tr.muted
                        ? 'bg-[#2d1616] border-[#ff4d2e] text-[#ff6b6b]'
                        : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5]'
                    }`}
                  >
                    {tr.muted ? (
                      <VolumeX className="w-3 h-3" />
                    ) : (
                      <Volume2 className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTrack(t.idx, { solo: !tr.solo })}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                      tr.solo
                        ? 'bg-[#ff9340] border-[#ff9340] text-black'
                        : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5]'
                    }`}
                  >
                    S
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                value={tr.volume}
                onChange={(e) =>
                  updateTrack(t.idx, { volume: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
          );
        })}

        <div className="pt-1.5 border-t border-[#262a34] space-y-1.5">
          <label className="flex items-center gap-2 text-[11px] text-[#f1f3f8] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.audioDucking}
              onChange={(e) =>
                onUpdateSettings({ audioDucking: e.target.checked })
              }
              className="accent-[#ff4d2e]"
            />
            <span>Auto-duck music during speech</span>
          </label>

          {settings.audioDucking && (
            <label className="flex flex-col gap-1 text-[10px] text-[#8b93a5]">
              Music level during voice ({Math.round(settings.duckingAmount * 100)}%)
              <input
                type="range"
                min={15}
                max={75}
                value={Math.round(settings.duckingAmount * 100)}
                onChange={(e) =>
                  onUpdateSettings({
                    duckingAmount: Number(e.target.value) / 100,
                  })
                }
              />
            </label>
          )}

          <label className="flex items-center gap-2 text-[11px] text-[#f1f3f8] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.whooshSfx}
              onChange={(e) =>
                onUpdateSettings({ whooshSfx: e.target.checked })
              }
              className="accent-[#ff4d2e]"
            />
            <span>Transition whoosh SFX</span>
          </label>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => onDetectBeats(0.55)}
              className="px-2 py-1.5 rounded-lg bg-[#0d0f13] hover:bg-[#191c22] border border-[#262a34] text-[10.5px] font-semibold text-[#2dd4bf] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Activity className="w-3 h-3" />
              <span>Detect Beats ({beatCount})</span>
            </button>
            <button
              type="button"
              onClick={onRemoveSilenceVoice}
              className="px-2 py-1.5 rounded-lg bg-[#0d0f13] hover:bg-[#191c22] border border-[#262a34] text-[10.5px] font-semibold text-[#ffd06b] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <VolumeX className="w-3 h-3" />
              <span>Remove Silence</span>
            </button>
          </div>
        </div>
      </div>

      {/* Individual Audio Clips */}
      <div className="space-y-2">
        <h5 className="text-[10px] font-bold uppercase tracking-wider text-[#8b93a5]">
          Audio Clips ({audioClips.length})
        </h5>

        {audioClips.length === 0 ? (
          <p className="text-xs text-[#8b93a5]">
            No audio clips loaded yet. Import voice-over, music, or add an SFX above.
          </p>
        ) : (
          audioClips.map((a) => {
            const isSel = selectedAudioId === a.id;
            return (
              <div
                key={a.id}
                onClick={() => onSelectAudio(a.id)}
                className={`p-2.5 rounded-xl border space-y-2 cursor-pointer ${
                  isSel
                    ? 'border-[#ff9340] bg-[#21252e]'
                    : 'border-[#262a34] bg-[#21252e]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#f1f3f8] truncate">
                      {a.name}
                    </div>
                    <div className="text-[10px] text-[#8b93a5] font-mono-num">
                      Track A{a.track + 1} · {a.dur.toFixed(1)}s
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSplitAudioClip(a.id);
                      }}
                      title={`Split at playhead (${currentTime.toFixed(1)}s)`}
                      className="p-1.5 rounded-lg bg-[#0d0f13] border border-[#262a34] text-[#f1f3f8] cursor-pointer"
                    >
                      <Scissors className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteAudioClip(a.id);
                      }}
                      title="Remove audio clip"
                      className="p-1.5 rounded-lg bg-[#0d0f13] border border-[#262a34] text-[#ff6b6b] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[10px] text-[#8b93a5]">
                    Volume ({a.volume}%)
                    <input
                      type="range"
                      min={0}
                      max={150}
                      value={a.volume}
                      onChange={(e) =>
                        onUpdateAudioClip(a.id, {
                          volume: Number(e.target.value),
                        })
                      }
                      className="w-full"
                    />
                  </label>

                  <label className="text-[10px] text-[#8b93a5]">
                    Sync delay (s)
                    <input
                      type="number"
                      min={-5}
                      max={5}
                      step={0.05}
                      value={a.delay}
                      onChange={(e) =>
                        onUpdateAudioClip(a.id, {
                          delay: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-xs text-[#f1f3f8] font-mono-num"
                    />
                  </label>

                  <label className="text-[10px] text-[#8b93a5]">
                    Fade in (s)
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.2}
                      value={a.fadeIn}
                      onChange={(e) =>
                        onUpdateAudioClip(a.id, {
                          fadeIn: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-xs text-[#f1f3f8] font-mono-num"
                    />
                  </label>

                  <label className="text-[10px] text-[#8b93a5]">
                    Fade out (s)
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.2}
                      value={a.fadeOut}
                      onChange={(e) =>
                        onUpdateAudioClip(a.id, {
                          fadeOut: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-xs text-[#f1f3f8] font-mono-num"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-3 pt-0.5">
                  <label className="flex items-center gap-1.5 text-[11px] text-[#f1f3f8] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={a.loop}
                      onChange={(e) =>
                        onUpdateAudioClip(a.id, { loop: e.target.checked })
                      }
                      className="accent-[#ff4d2e]"
                    />
                    <span>Loop</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-[#f1f3f8] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={a.noiseReduction}
                      onChange={(e) =>
                        onUpdateAudioClip(a.id, {
                          noiseReduction: e.target.checked,
                        })
                      }
                      className="accent-[#ff4d2e]"
                    />
                    <span>Denoise</span>
                  </label>
                </div>

                {/* Per-clip Volume Keyframes */}
                <div className="pt-1.5 border-t border-[#262a34]/70 space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#8b93a5] font-semibold">
                      Volume Keyframes ({a.volumeKeyframes?.length || 0})
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rel = Math.max(
                          0,
                          Math.min(1, (currentTime - a.startOffset) / Math.max(0.2, a.dur))
                        );
                        const cur = a.volumeKeyframes || [];
                        const next = [
                          ...cur.filter((k) => Math.abs(k.t - rel) >= 0.04),
                          { t: Number(rel.toFixed(2)), v: a.volume },
                        ].sort((x, y) => x.t - y.t);
                        onUpdateAudioClip(a.id, { volumeKeyframes: next });
                      }}
                      className="px-1.5 py-0.5 rounded bg-[#0d0f13] border border-[#262a34] text-[#2dd4bf] cursor-pointer"
                    >
                      + Keyframe @ Playhead
                    </button>
                  </div>
                  {a.volumeKeyframes && a.volumeKeyframes.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {a.volumeKeyframes.map((kf, ki) => (
                        <div
                          key={ki}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0d0f13] border border-[#262a34] text-[10px] font-mono-num text-[#f1f3f8]"
                        >
                          <span>{(kf.t * 100).toFixed(0)}%:</span>
                          <input
                            type="number"
                            min={0}
                            max={150}
                            step={5}
                            value={kf.v}
                            onChange={(e) => {
                              const next = a.volumeKeyframes!.map((pt, idx) =>
                                idx === ki ? { ...pt, v: Number(e.target.value) || 0 } : pt
                              );
                              onUpdateAudioClip(a.id, { volumeKeyframes: next });
                            }}
                            className="w-9 bg-transparent text-right text-[#ff9340]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = a.volumeKeyframes!.filter((_, idx) => idx !== ki);
                              onUpdateAudioClip(a.id, { volumeKeyframes: next });
                            }}
                            className="text-[#ff6b6b] cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
