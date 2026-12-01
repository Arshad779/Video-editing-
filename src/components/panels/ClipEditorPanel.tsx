import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  FlipHorizontal2,
  FlipVertical2,
  Layers,
  Plus,
  RotateCw,
  Snowflake,
  Trash2,
} from 'lucide-react';
import {
  COLOR_FILTERS,
  MOTION_PRESETS,
  TRANSITION_PRESETS,
} from '../../data/presets';
import type { VisualClip } from '../../types/editor';
import { mediaRegistry } from '../../utils/mediaRegistry';

interface ClipEditorPanelProps {
  clips: VisualClip[];
  selectedClipId: string | null;
  onSelectClip: (id: string) => void;
  onUpdateClip: (id: string, patch: Partial<VisualClip>) => void;
  onReorderClip: (id: string, dir: -1 | 1) => void;
  onDeleteClip: (id: string) => void;
  onFreezeFrame: (id: string) => void;
  onInsertAfterSelected: () => void;
}

export const ClipEditorPanel: React.FC<ClipEditorPanelProps> = ({
  clips,
  selectedClipId,
  onSelectClip,
  onUpdateClip,
  onReorderClip,
  onDeleteClip,
  onFreezeFrame,
  onInsertAfterSelected,
}) => {
  const selected = clips.find((c) => c.id === selectedClipId) || null;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-base font-bold text-[#f1f3f8]">Clips &amp; Video Tools</h4>
          <p className="text-xs text-[#8b93a5] mt-0.5">
            Trim, speed, crop, rotate, flip, color adjust, PiP overlay, or green-screen selected clip.
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onInsertAfterSelected}
        className="w-full py-2 px-3 rounded-xl bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Insert photo / video after selected</span>
      </button>

      {/* Selected Clip Inspector */}
      {selected && (
        <div className="p-3 rounded-xl bg-[#21252e]/80 border border-[#ff9340]/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#ff9340] truncate">
              Editing: {selected.name}
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateClip(selected.id, {
                  track: selected.track === 0 ? 1 : 0,
                  scale: selected.track === 0 ? 0.38 : 1,
                })
              }
              className="px-2 py-1 rounded-lg bg-[#0d0f13] border border-[#262a34] text-[11px] font-semibold text-[#f1f3f8] inline-flex items-center gap-1 cursor-pointer shrink-0"
              title="Move between Main Video Track (V1) and Overlay PiP Track (V2)"
            >
              <Layers className="w-3 h-3 text-[#5ce1e6]" />
              <span>{selected.track === 0 ? 'Send to V2 PiP' : 'Move to V1 Main'}</span>
            </button>
          </div>

          {/* Timing, Speed, Freeze, Reverse */}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-[#8b93a5]">
              Duration (s)
              <input
                type="number"
                min={0.3}
                max={120}
                step={0.1}
                value={Number(selected.dur.toFixed(2))}
                onChange={(e) =>
                  onUpdateClip(selected.id, {
                    dur: Math.max(0.3, Number(e.target.value) || 2),
                  })
                }
                className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1 text-xs text-[#f1f3f8] font-mono-num"
              />
            </label>

            <label className="text-[11px] text-[#8b93a5]">
              Speed ({selected.speed}x)
              <input
                type="range"
                min={0.25}
                max={4}
                step={0.25}
                value={selected.speed}
                onChange={(e) =>
                  onUpdateClip(selected.id, { speed: Number(e.target.value) })
                }
                className="w-full"
              />
            </label>

            {selected.kind === 'video' && (
              <>
                <label className="text-[11px] text-[#8b93a5]">
                  Trim In (s)
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, selected.sourceDuration - 0.3)}
                    step={0.1}
                    value={Number(selected.inPoint.toFixed(1))}
                    onChange={(e) =>
                      onUpdateClip(selected.id, {
                        inPoint: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1 text-xs text-[#f1f3f8] font-mono-num"
                  />
                </label>

                <label className="text-[11px] text-[#8b93a5]">
                  Clip audio ({selected.volume}%)
                  <input
                    type="range"
                    min={0}
                    max={150}
                    value={selected.volume}
                    onChange={(e) =>
                      onUpdateClip(selected.id, {
                        volume: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </label>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdateClip(selected.id, {
                  rotation: (selected.rotation + 90) % 360,
                })
              }
              className="px-2 py-1.5 rounded-lg bg-[#0d0f13] border border-[#262a34] text-xs text-[#f1f3f8] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Rotate 90°</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateClip(selected.id, { flipH: !selected.flipH })
              }
              className={`px-2 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 cursor-pointer ${
                selected.flipH
                  ? 'bg-[#ff4d2e]/20 border-[#ff4d2e] text-white'
                  : 'bg-[#0d0f13] border-[#262a34] text-[#f1f3f8]'
              }`}
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              <span>Flip H</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateClip(selected.id, { flipV: !selected.flipV })
              }
              className={`px-2 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 cursor-pointer ${
                selected.flipV
                  ? 'bg-[#ff4d2e]/20 border-[#ff4d2e] text-white'
                  : 'bg-[#0d0f13] border-[#262a34] text-[#f1f3f8]'
              }`}
            >
              <FlipVertical2 className="w-3.5 h-3.5" />
              <span>Flip V</span>
            </button>
            <button
              type="button"
              onClick={() => onFreezeFrame(selected.id)}
              className={`px-2 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 cursor-pointer ${
                selected.freezeFrame
                  ? 'bg-[#5ce1e6]/20 border-[#5ce1e6] text-white'
                  : 'bg-[#0d0f13] border-[#262a34] text-[#f1f3f8]'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5" />
              <span>Freeze</span>
            </button>
            {selected.kind === 'video' && (
              <label className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#0d0f13] border border-[#262a34] text-xs text-[#f1f3f8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected.reversed}
                  onChange={(e) =>
                    onUpdateClip(selected.id, { reversed: e.target.checked })
                  }
                  className="accent-[#ff4d2e]"
                />
                <span>Reverse (frame seek)</span>
              </label>
            )}
          </div>

          {/* Transform, Crop, Opacity & PiP */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#262a34]">
            <label className="text-[11px] text-[#8b93a5]">
              Scale / Resize ({Math.round(selected.scale * 100)}%)
              <input
                type="range"
                min={20}
                max={200}
                value={Math.round(selected.scale * 100)}
                onChange={(e) =>
                  onUpdateClip(selected.id, {
                    scale: Number(e.target.value) / 100,
                  })
                }
                className="w-full"
              />
            </label>

            <label className="text-[11px] text-[#8b93a5]">
              Opacity ({selected.opacity}%)
              <input
                type="range"
                min={0}
                max={100}
                value={selected.opacity}
                onChange={(e) =>
                  onUpdateClip(selected.id, { opacity: Number(e.target.value) })
                }
                className="w-full"
              />
            </label>

            <label className="text-[11px] text-[#8b93a5]">
              Crop Width ({Math.round(selected.crop.w * 100)}%)
              <input
                type="range"
                min={25}
                max={100}
                value={Math.round(selected.crop.w * 100)}
                onChange={(e) => {
                  const w = Number(e.target.value) / 100;
                  onUpdateClip(selected.id, {
                    crop: {
                      ...selected.crop,
                      w,
                      x: Math.max(0, (1 - w) / 2),
                    },
                  });
                }}
                className="w-full"
              />
            </label>

            <label className="text-[11px] text-[#8b93a5]">
              Crop Height ({Math.round(selected.crop.h * 100)}%)
              <input
                type="range"
                min={25}
                max={100}
                value={Math.round(selected.crop.h * 100)}
                onChange={(e) => {
                  const h = Number(e.target.value) / 100;
                  onUpdateClip(selected.id, {
                    crop: {
                      ...selected.crop,
                      h,
                      y: Math.max(0, (1 - h) / 2),
                    },
                  });
                }}
                className="w-full"
              />
            </label>

            {selected.track === 1 && (
              <>
                <label className="text-[11px] text-[#8b93a5]">
                  PiP X Position ({Math.round(selected.pipX * 100)}%)
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={Math.round(selected.pipX * 100)}
                    onChange={(e) =>
                      onUpdateClip(selected.id, {
                        pipX: Number(e.target.value) / 100,
                      })
                    }
                    className="w-full"
                  />
                </label>
                <label className="text-[11px] text-[#8b93a5]">
                  PiP Y Position ({Math.round(selected.pipY * 100)}%)
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={Math.round(selected.pipY * 100)}
                    onChange={(e) =>
                      onUpdateClip(selected.id, {
                        pipY: Number(e.target.value) / 100,
                      })
                    }
                    className="w-full"
                  />
                </label>
              </>
            )}
          </div>

          {/* Color & Optical Adjustments */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#262a34]">
            <label className="text-[11px] text-[#8b93a5]">
              Clip Filter
              <select
                value={selected.filter}
                onChange={(e) =>
                  onUpdateClip(selected.id, { filter: e.target.value })
                }
                className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1 text-xs text-[#f1f3f8]"
              >
                <option value="inherit">Use Master Filter</option>
                {Object.entries(COLOR_FILTERS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-[11px] text-[#8b93a5]">
              Exposure ({selected.exposure})
              <input
                type="range"
                min={-60}
                max={60}
                value={selected.exposure}
                onChange={(e) =>
                  onUpdateClip(selected.id, {
                    exposure: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </label>

            <label className="text-[11px] text-[#8b93a5]">
              Brightness ({selected.brightness})
              <input
                type="range"
                min={-60}
                max={60}
                value={selected.brightness}
                onChange={(e) =>
                  onUpdateClip(selected.id, {
                    brightness: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </label>

            <label className="text-[11px] text-[#8b93a5]">
              Contrast ({selected.contrast})
              <input
                type="range"
                min={-60}
                max={80}
                value={selected.contrast}
                onChange={(e) =>
                  onUpdateClip(selected.id, {
                    contrast: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </label>

            <label className="text-[11px] text-[#8b93a5]">
              Saturation ({selected.saturation})
              <input
                type="range"
                min={-100}
                max={100}
                value={selected.saturation}
                onChange={(e) =>
                  onUpdateClip(selected.id, {
                    saturation: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </label>

            <label className="text-[11px] text-[#8b93a5]">
              Blur ({selected.blur}px) / Sharpen ({selected.sharpen}%)
              <div className="flex gap-1.5">
                <input
                  type="range"
                  min={0}
                  max={20}
                  value={selected.blur}
                  onChange={(e) =>
                    onUpdateClip(selected.id, { blur: Number(e.target.value) })
                  }
                  className="w-1/2"
                  title="Blur"
                />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={selected.sharpen}
                  onChange={(e) =>
                    onUpdateClip(selected.id, {
                      sharpen: Number(e.target.value),
                    })
                  }
                  className="w-1/2"
                  title="Sharpen"
                />
              </div>
            </label>
          </div>

          {/* Chroma Key / Green Screen */}
          <div className="pt-2 border-t border-[#262a34] space-y-1.5">
            <label className="flex items-center gap-2 text-xs text-[#f1f3f8] cursor-pointer">
              <input
                type="checkbox"
                checked={selected.chromaKey.enabled}
                onChange={(e) =>
                  onUpdateClip(selected.id, {
                    chromaKey: {
                      ...selected.chromaKey,
                      enabled: e.target.checked,
                    },
                  })
                }
                className="accent-[#ff4d2e]"
              />
              <span>Chroma Key (Green Screen Removal)</span>
            </label>
            {selected.chromaKey.enabled && (
              <div className="grid grid-cols-3 gap-2 items-center">
                <input
                  type="color"
                  value={selected.chromaKey.color}
                  onChange={(e) =>
                    onUpdateClip(selected.id, {
                      chromaKey: {
                        ...selected.chromaKey,
                        color: e.target.value,
                      },
                    })
                  }
                  className="w-full h-7 rounded bg-[#0d0f13] border border-[#262a34]"
                />
                <label className="text-[10px] text-[#8b93a5]">
                  Strength
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={selected.chromaKey.similarity}
                    onChange={(e) =>
                      onUpdateClip(selected.id, {
                        chromaKey: {
                          ...selected.chromaKey,
                          similarity: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </label>
                <label className="text-[10px] text-[#8b93a5]">
                  Edge soft
                  <input
                    type="range"
                    min={5}
                    max={90}
                    value={selected.chromaKey.smoothness}
                    onChange={(e) =>
                      onUpdateClip(selected.id, {
                        chromaKey: {
                          ...selected.chromaKey,
                          smoothness: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Clip List */}
      <div className="space-y-2">
        {clips.length === 0 ? (
          <p className="text-xs text-[#8b93a5]">
            Imported photos and video clips appear here with duration, camera move, transition, and label controls.
          </p>
        ) : (
          clips.map((c, idx) => {
            const isSel = c.id === selectedClipId;
            const asset = mediaRegistry.getAsset(c.assetId);
            return (
              <div
                key={c.id}
                onClick={() => onSelectClip(c.id)}
                className={`grid grid-cols-[54px_1fr] gap-2.5 p-2 rounded-xl border cursor-pointer ${
                  isSel
                    ? 'border-[#ff9340] bg-[#21252e]'
                    : 'border-[#262a34] bg-[#21252e]/50 hover:border-[#383f4e]'
                }`}
              >
                {c.kind === 'image' && asset?.url ? (
                  <img
                    src={asset.url}
                    alt={c.name}
                    className="w-[54px] h-[54px] object-cover rounded-lg"
                  />
                ) : (
                  <div className="w-[54px] h-[54px] rounded-lg bg-[#1e3a52] grid place-items-center text-xs font-bold text-white">
                    VID
                  </div>
                )}

                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-[#f1f3f8]">
                      #{idx + 1} {c.track === 1 ? '(PiP)' : ''}
                    </span>
                    <input
                      type="number"
                      min={0.3}
                      step={0.5}
                      value={Number(c.dur.toFixed(1))}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onUpdateClip(c.id, {
                          dur: Math.max(0.3, Number(e.target.value) || 3),
                        })
                      }
                      className="w-14 bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-xs font-mono-num text-[#f1f3f8]"
                    />
                    <div className="ml-auto flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReorderClip(c.id, -1);
                        }}
                        className="p-1 rounded bg-[#0d0f13] border border-[#262a34] text-[#8b93a5] hover:text-white cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReorderClip(c.id, 1);
                        }}
                        className="p-1 rounded bg-[#0d0f13] border border-[#262a34] text-[#8b93a5] hover:text-white cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteClip(c.id);
                        }}
                        className="p-1 rounded bg-[#0d0f13] border border-[#262a34] text-[#ff6b6b] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={c.fx}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onUpdateClip(c.id, { fx: e.target.value })
                      }
                      className="bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-1 text-[11px] text-[#f1f3f8]"
                    >
                      <option value="auto">Move: Auto</option>
                      {MOTION_PRESETS.map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={c.tr}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onUpdateClip(c.id, { tr: e.target.value })
                      }
                      className="bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-1 text-[11px] text-[#f1f3f8]"
                    >
                      <option value="auto">Trans: Auto</option>
                      {TRANSITION_PRESETS.map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <input
                    type="text"
                    value={c.txt}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      onUpdateClip(c.id, { txt: e.target.value })
                    }
                    placeholder="Photo label, e.g. 700 HP · Twin-Turbo V8"
                    className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-2 py-1 text-[11px] text-[#f1f3f8]"
                  />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
