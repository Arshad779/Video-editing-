import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FlipHorizontal2,
  FlipVertical2,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Snowflake,
} from 'lucide-react';
import {
  COLOR_FILTERS,
  MOTION_PRESETS,
  SPEED_CURVE_PRESETS,
  TRANSITION_PRESETS,
} from '../data/presets';
import type {
  AudioClip,
  CaptionItem,
  SpeedCurvePoint,
  TabId,
  TextOverlayItem,
  TextStyleConfig,
  VisualClip,
} from '../types/editor';
import { buildWordsForEditedText } from '../utils/asr';
import { clamp } from '../utils/timelineMath';

interface InspectorPanelProps {
  selectedClip: VisualClip | null;
  selectedClipRange?: { a: number; b: number; d: number } | null;
  currentTime?: number;
  selectedText: TextOverlayItem | null;
  selectedCaption: CaptionItem | null;
  captionStyle?: TextStyleConfig;
  selectedAudio: AudioClip | null;
  onUpdateVisualClip: (id: string, patch: Partial<VisualClip>) => void;
  onFreezeFrame: (id: string) => void;
  onUpdateText: (id: string, patch: Partial<TextOverlayItem>) => void;
  onUpdateCaption: (id: string, patch: Partial<CaptionItem>) => void;
  onApplyCaptionLayoutToAll?: (captionId: string) => void;
  onUpdateAudio: (id: string, patch: Partial<AudioClip>) => void;
  onOpenTab: (tab: TabId) => void;
  onSnapshotUndo?: () => void;
}

const DEFAULT_CURVE: SpeedCurvePoint[] = [
  { t: 0, v: 0.35 },
  { t: 0.25, v: 0.8 },
  { t: 0.5, v: 3.8 },
  { t: 0.75, v: 0.8 },
  { t: 1, v: 0.35 },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  selectedClip,
  selectedClipRange,
  currentTime = 0,
  selectedText,
  selectedCaption,
  captionStyle,
  selectedAudio,
  onUpdateVisualClip,
  onFreezeFrame,
  onUpdateText,
  onUpdateCaption,
  onApplyCaptionLayoutToAll,
  onUpdateAudio,
  onOpenTab,
  onSnapshotUndo,
}) => {
  const [openAdj, setOpenAdj] = useState(true);
  const [openAdvancedClip, setOpenAdvancedClip] = useState(false);
  const [openSpeed, setOpenSpeed] = useState(true);
  const [openColor, setOpenColor] = useState(true);
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const curveSvgRef = useRef<SVGSVGElement | null>(null);

  const clip = selectedClip;

  const updateWheelFromPointer = (clientX: number, clientY: number) => {
    if (!clip || !wheelRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const radius = rect.width / 2;
    const dist = Math.min(radius, Math.hypot(dx, dy));
    const sat = Math.round((dist / radius) * 100);
    const hue = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360);
    onUpdateVisualClip(clip.id, { colorWheelHue: hue, colorWheelSat: sat });
  };

  const handleWheelPointerDown = (e: React.PointerEvent) => {
    if (!clip) return;
    e.preventDefault();
    updateWheelFromPointer(e.clientX, e.clientY);
    const onMove = (ev: PointerEvent) =>
      updateWheelFromPointer(ev.clientX, ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startCurvePointDrag = (idx: number, e: React.PointerEvent) => {
    if (!clip || !curveSvgRef.current) return;
    e.preventDefault();
    const basePoints =
      clip.speedCurve && clip.speedCurve.length >= 2
        ? clip.speedCurve
        : DEFAULT_CURVE;

    const onMove = (ev: PointerEvent) => {
      const svg = curveSvgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const normY = clamp(1 - (ev.clientY - rect.top) / rect.height, 0, 1);
      const nextVal = Number((0.1 + normY * 7.9).toFixed(2));
      const nextCurve = basePoints.map((pt, i) =>
        i === idx ? { ...pt, v: nextVal } : pt
      );
      onUpdateVisualClip(clip.id, {
        speedMode: 'curve',
        speedCurve: nextCurve,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const wheelHue = clip?.colorWheelHue ?? 0;
  const wheelSat = clip?.colorWheelSat ?? 0;
  const rad = (wheelHue * Math.PI) / 180;
  const puckX = 50 + (wheelSat / 100) * 44 * Math.cos(rad);
  const puckY = 50 + (wheelSat / 100) * 44 * Math.sin(rad);

  const curvePts =
    clip?.speedCurve && clip.speedCurve.length >= 2
      ? clip.speedCurve
      : DEFAULT_CURVE;

  const polylineStr = curvePts
    .map((pt) => {
      const x = 10 + pt.t * 220;
      const y = 78 - clamp((pt.v - 0.1) / 7.9, 0, 1) * 68;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <aside
      aria-label="Inspector Panel"
      className="bg-[#14161b] border border-[#262a34] rounded-lg h-full overflow-y-auto flex flex-col select-none"
    >
      {/* Inspector Header */}
      <div className="px-3 py-1.5 border-b border-[#262a34] flex items-center justify-between gap-2 shrink-0 bg-[#171920]">
        <div className="min-w-0">
          <h3 className="text-xs font-bold text-[#f1f3f8]">Inspector Panel</h3>
          <p className="text-[10px] text-[#8b93a5] truncate">
            {clip
              ? `Video clip: ${clip.name}`
              : selectedText
              ? `${
                  selectedText.kind === 'sticker'
                    ? 'Sticker'
                    : selectedText.kind === 'carspec'
                    ? 'Car Spec'
                    : selectedText.kind === 'speedometer'
                    ? 'Speedometer'
                    : 'Text'
                }: ${selectedText.text}`
              : selectedCaption
              ? `Caption: ${selectedCaption.text}`
              : selectedAudio
              ? `Audio: ${selectedAudio.name}`
              : 'Video clip'}
          </p>
        </div>

        {clip && (
          <button
            type="button"
            title="Reset Transform & Color Adjustments"
            onClick={() => {
              onSnapshotUndo?.();
              onUpdateVisualClip(clip.id, {
                posX: 0,
                posY: 0,
                scale: clip.track === 1 ? 0.38 : 1,
                rotation: 0,
                flipH: false,
                flipV: false,
                opacity: 100,
                speed: 1,
                speedMode: 'normal',
                reversed: false,
                stabilize: 0,
                crop: { x: 0, y: 0, w: 1, h: 1 },
                exposure: 0,
                brightness: 0,
                contrast: 0,
                saturation: 0,
                highlights: 0,
                shadows: 0,
                temperature: 0,
                tint: 0,
                colorWheelHue: 0,
                colorWheelSat: 0,
              });
            }}
            className="p-1.5 rounded-md bg-[#21252e] hover:bg-[#2a2f3a] border border-[#303644] text-[#8b93a5] hover:text-[#f1f3f8] cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Non-visual Quick Editors if User Selected Text/Caption/Audio */}
      {selectedText && (
        <div className="px-2.5 py-2 border-b border-[#262a34] space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-[#2dd4bf]">
              {selectedText.kind === 'sticker'
                ? 'Sticker Layer'
                : selectedText.kind === 'carspec'
                ? 'Car Spec Card'
                : selectedText.kind === 'speedometer'
                ? 'Speedometer Overlay'
                : 'Text Layer'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenTab('anim')}
                className="text-[10px] font-semibold text-[#5ce1e6] hover:underline cursor-pointer"
              >
                Animate
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenTab(
                    selectedText.kind === 'sticker'
                      ? 'stk'
                      : selectedText.kind === 'carspec' || selectedText.kind === 'speedometer'
                      ? 'car'
                      : 'txt'
                  )
                }
                className="text-[10px] font-semibold text-[#ff9340] hover:underline cursor-pointer"
              >
                Style →
              </button>
            </div>
          </div>
          {selectedText.kind !== 'carspec' && selectedText.kind !== 'speedometer' && (
            <input
              type="text"
              value={selectedText.text}
              onChange={(e) => onUpdateText(selectedText.id, { text: e.target.value })}
              className="w-full bg-[#0d0f13] border border-[#262a34] rounded-md px-2 py-0.5 text-xs text-[#f1f3f8]"
            />
          )}
          {selectedText.kind === 'carspec' && selectedText.carSpec && (
            <div className="grid grid-cols-2 gap-1 text-[10px]">
              <input
                type="text"
                value={selectedText.carSpec.carName}
                onChange={(e) =>
                  onUpdateText(selectedText.id, {
                    text: e.target.value,
                    carSpec: { ...selectedText.carSpec!, carName: e.target.value },
                  })
                }
                className="col-span-2 bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-[#f1f3f8]"
                placeholder="Model"
              />
              <input
                type="text"
                value={selectedText.carSpec.horsepower}
                onChange={(e) =>
                  onUpdateText(selectedText.id, {
                    carSpec: { ...selectedText.carSpec!, horsepower: e.target.value },
                  })
                }
                className="bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-[#f1f3f8]"
                placeholder="HP"
              />
              <input
                type="text"
                value={selectedText.carSpec.topSpeed}
                onChange={(e) =>
                  onUpdateText(selectedText.id, {
                    carSpec: { ...selectedText.carSpec!, topSpeed: e.target.value },
                  })
                }
                className="bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-[#f1f3f8]"
                placeholder="Top Speed"
              />
            </div>
          )}
          {selectedText.kind === 'speedometer' && selectedText.speedometer && (
            <div className="grid grid-cols-2 gap-1 text-[10px]">
              <label className="text-[#8b93a5]">
                Peak Speed
                <input
                  type="number"
                  value={selectedText.speedometer.targetSpeed}
                  onChange={(e) =>
                    onUpdateText(selectedText.id, {
                      speedometer: {
                        ...selectedText.speedometer!,
                        targetSpeed: Number(e.target.value) || 200,
                      },
                    })
                  }
                  className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-[#f1f3f8] font-mono-num"
                />
              </label>
              <label className="text-[#8b93a5]">
                Dial Max
                <input
                  type="number"
                  value={selectedText.speedometer.maxSpeed}
                  onChange={(e) =>
                    onUpdateText(selectedText.id, {
                      speedometer: {
                        ...selectedText.speedometer!,
                        maxSpeed: Number(e.target.value) || 340,
                      },
                    })
                  }
                  className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-[#f1f3f8] font-mono-num"
                />
              </label>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 text-[10px] text-[#8b93a5]">
            <label className="flex items-center gap-1">
              <span>X</span>
              <input
                type="range"
                min={4}
                max={96}
                value={Math.round((selectedText.style.x ?? 0.5) * 100)}
                onChange={(e) =>
                  onUpdateText(selectedText.id, {
                    style: { ...selectedText.style, x: Number(e.target.value) / 100 },
                  })
                }
                className="w-full"
              />
            </label>
            <label className="flex items-center gap-1">
              <span>Y</span>
              <input
                type="range"
                min={4}
                max={96}
                value={Math.round(selectedText.style.y * 100)}
                onChange={(e) =>
                  onUpdateText(selectedText.id, {
                    style: { ...selectedText.style, y: Number(e.target.value) / 100 },
                  })
                }
                className="w-full"
              />
            </label>
            <label className="flex items-center gap-1">
              <span>Size</span>
              <input
                type="range"
                min={2}
                max={22}
                step={0.5}
                value={Number((selectedText.style.size * 100).toFixed(1))}
                onChange={(e) =>
                  onUpdateText(selectedText.id, {
                    style: {
                      ...selectedText.style,
                      size: Number(e.target.value) / 100,
                    },
                  })
                }
                className="w-full"
              />
            </label>
            <label className="flex items-center gap-1">
              <span>Rot</span>
              <input
                type="range"
                min={-180}
                max={180}
                value={selectedText.style.rotation || 0}
                onChange={(e) =>
                  onUpdateText(selectedText.id, {
                    style: {
                      ...selectedText.style,
                      rotation: Number(e.target.value),
                    },
                  })
                }
                className="w-full"
              />
            </label>
          </div>
        </div>
      )}

      {selectedCaption && (
        <div className="p-2.5 border-b border-[#262a34] space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#d08bff]">
              Selected Subtitle
            </span>
            {onApplyCaptionLayoutToAll && (
              <button
                type="button"
                onClick={() => onApplyCaptionLayoutToAll(selectedCaption.id)}
                className="text-[10px] font-semibold text-[#ff9340] hover:underline cursor-pointer"
              >
                Apply to all captions
              </button>
            )}
          </div>
          <textarea
            rows={2}
            dir="auto"
            value={selectedCaption.text}
            onChange={(e) =>
              onUpdateCaption(selectedCaption.id, {
                text: e.target.value,
                words: buildWordsForEditedText(
                  e.target.value,
                  selectedCaption.a,
                  selectedCaption.b
                ),
              })
            }
            className="w-full bg-[#0d0f13] border border-[#262a34] rounded-md p-1.5 text-xs text-[#f1f3f8]"
          />
          <div className="grid grid-cols-2 gap-2 text-[10.5px] text-[#8b93a5]">
            <label>
              Start (s)
              <input
                type="number"
                step={0.1}
                value={Number(selectedCaption.a.toFixed(1))}
                onChange={(e) => {
                  const nextA = Math.max(0, Number(e.target.value) || 0);
                  const nextB = Math.max(nextA + 0.2, selectedCaption.b);
                  onUpdateCaption(selectedCaption.id, {
                    a: nextA,
                    b: nextB,
                    words: buildWordsForEditedText(selectedCaption.text, nextA, nextB),
                  });
                }}
                className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-2 py-0.5 text-xs text-[#f1f3f8] font-mono-num"
              />
            </label>
            <label>
              End (s)
              <input
                type="number"
                step={0.1}
                value={Number(selectedCaption.b.toFixed(1))}
                onChange={(e) => {
                  const nextB = Math.max(
                    selectedCaption.a + 0.2,
                    Number(e.target.value) || 1
                  );
                  onUpdateCaption(selectedCaption.id, {
                    b: nextB,
                    words: buildWordsForEditedText(
                      selectedCaption.text,
                      selectedCaption.a,
                      nextB
                    ),
                  });
                }}
                className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-2 py-0.5 text-xs text-[#f1f3f8] font-mono-num"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[10px] text-[#8b93a5] pt-0.5">
            <label className="flex items-center gap-1">
              <span>X</span>
              <input
                type="range"
                min={4}
                max={96}
                value={Math.round(
                  (selectedCaption.x ?? captionStyle?.x ?? 0.5) * 100
                )}
                onChange={(e) =>
                  onUpdateCaption(selectedCaption.id, {
                    x: Number(e.target.value) / 100,
                  })
                }
                className="w-full"
              />
            </label>
            <label className="flex items-center gap-1">
              <span>Y</span>
              <input
                type="range"
                min={4}
                max={96}
                value={Math.round(
                  (selectedCaption.y ?? captionStyle?.y ?? 0.82) * 100
                )}
                onChange={(e) =>
                  onUpdateCaption(selectedCaption.id, {
                    y: Number(e.target.value) / 100,
                  })
                }
                className="w-full"
              />
            </label>
            <label className="flex items-center gap-1">
              <span>Size</span>
              <input
                type="range"
                min={2}
                max={22}
                step={0.5}
                value={Number(
                  ((selectedCaption.size ?? captionStyle?.size ?? 0.055) * 100).toFixed(
                    1
                  )
                )}
                onChange={(e) =>
                  onUpdateCaption(selectedCaption.id, {
                    size: Number(e.target.value) / 100,
                  })
                }
                className="w-full"
              />
            </label>
            <label className="flex items-center gap-1">
              <span>Rot</span>
              <input
                type="range"
                min={-180}
                max={180}
                value={
                  selectedCaption.rotation ?? captionStyle?.rotation ?? 0
                }
                onChange={(e) =>
                  onUpdateCaption(selectedCaption.id, {
                    rotation: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('cap')}
            className="w-full py-1 rounded-md bg-[#21252e] border border-[#303644] text-[11px] font-semibold text-[#ff9340] cursor-pointer"
          >
            Open Caption Style &amp; Templates
          </button>
        </div>
      )}

      {selectedAudio && (
        <div className="p-2.5 border-b border-[#262a34] space-y-1.5">
          <div className="text-[11px] font-bold text-[#2dd4bf]">Selected Audio Clip</div>
          <label className="block text-[10.5px] text-[#8b93a5]">
            Volume ({selectedAudio.volume}%)
            <input
              type="range"
              min={0}
              max={150}
              value={selectedAudio.volume}
              onChange={(e) =>
                onUpdateAudio(selectedAudio.id, { volume: Number(e.target.value) })
              }
              className="w-full"
            />
          </label>
          <div className="grid grid-cols-2 gap-1.5 text-[10px] text-[#8b93a5]">
            <label>
              Fade In (s)
              <input
                type="number"
                min={0}
                max={10}
                step={0.2}
                value={selectedAudio.fadeIn}
                onChange={(e) =>
                  onUpdateAudio(selectedAudio.id, {
                    fadeIn: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-xs text-[#f1f3f8] font-mono-num"
              />
            </label>
            <label>
              Fade Out (s)
              <input
                type="number"
                min={0}
                max={10}
                step={0.2}
                value={selectedAudio.fadeOut}
                onChange={(e) =>
                  onUpdateAudio(selectedAudio.id, {
                    fadeOut: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-xs text-[#f1f3f8] font-mono-num"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('aud')}
            className="w-full py-1 rounded-md bg-[#21252e] border border-[#303644] text-[11px] font-semibold text-[#ff9340] cursor-pointer"
          >
            Audio Mixer &amp; Keyframes
          </button>
        </div>
      )}

      {/* Main Visual Clip Inspector Sections */}
      <div className={`divide-y divide-[#262a34] ${!clip ? 'opacity-50 pointer-events-none' : ''}`}>
        {/* SECTION 1: Video Adjustments */}
        <div className="px-2.5 py-2 space-y-1.5">
          <button
            type="button"
            onClick={() => setOpenAdj((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-bold text-[#f1f3f8] cursor-pointer"
          >
            <span className="flex items-center gap-1">
              {openAdj ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#8b93a5]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[#8b93a5]" />
              )}
              Video Adjustments
            </span>
          </button>

          {openAdj && (
            <div className="space-y-1.5">
              {/* Position X / Y */}
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#8b93a5] shrink-0">Position</span>
                <div className="flex items-center gap-1">
                  <label className="flex items-center gap-1 text-[#8b93a5]">
                    X
                    <input
                      aria-label="Position X"
                      type="number"
                      step={5}
                      min={-500}
                      max={500}
                      value={clip?.posX ?? 0}
                      onChange={(e) =>
                        clip &&
                        onUpdateVisualClip(clip.id, {
                          posX: clamp(Number(e.target.value) || 0, -500, 500),
                        })
                      }
                      className="w-12 bg-[#0d0f13] border border-[#262a34] rounded px-1 py-0.5 text-[11px] text-[#f1f3f8] font-mono-num text-right"
                    />
                  </label>
                  <label className="flex items-center gap-1 text-[#8b93a5]">
                    Y
                    <input
                      aria-label="Position Y"
                      type="number"
                      step={5}
                      min={-500}
                      max={500}
                      value={clip?.posY ?? 0}
                      onChange={(e) =>
                        clip &&
                        onUpdateVisualClip(clip.id, {
                          posY: clamp(Number(e.target.value) || 0, -500, 500),
                        })
                      }
                      className="w-12 bg-[#0d0f13] border border-[#262a34] rounded px-1 py-0.5 text-[11px] text-[#f1f3f8] font-mono-num text-right"
                    />
                  </label>
                </div>
              </div>

              {/* Scale Stepper + 4K Fit */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="text-[#8b93a5]">Scale</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        clip &&
                        onUpdateVisualClip(clip.id, {
                          scale: clamp(Number((clip.scale - 0.1).toFixed(2)), 0.2, 3),
                        })
                      }
                      className="p-1 rounded bg-[#21252e] border border-[#303644] text-[#f1f3f8] cursor-pointer"
                      aria-label="Decrease scale"
                    >
                      <Minus className="w-2.5 h-2.5" />
                    </button>
                    <input
                      aria-label="Scale value"
                      type="number"
                      step={0.05}
                      min={0.2}
                      max={3}
                      value={Number((clip?.scale ?? 1).toFixed(2))}
                      onChange={(e) =>
                        clip &&
                        onUpdateVisualClip(clip.id, {
                          scale: clamp(Number(e.target.value) || 1, 0.2, 3),
                        })
                      }
                      className="w-11 bg-[#0d0f13] border border-[#262a34] rounded px-1 py-0.5 text-[11px] text-[#f1f3f8] font-mono-num text-center"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        clip &&
                        onUpdateVisualClip(clip.id, {
                          scale: clamp(Number((clip.scale + 0.1).toFixed(2)), 0.2, 3),
                        })
                      }
                      className="p-1 rounded bg-[#21252e] border border-[#303644] text-[#f1f3f8] cursor-pointer"
                      aria-label="Increase scale"
                    >
                      <Plus className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        clip &&
                        onUpdateVisualClip(clip.id, {
                          scale: 1,
                          posX: 0,
                          posY: 0,
                        })
                      }
                      className="px-1.5 py-0.5 rounded bg-[#21252e] hover:bg-[#2a2f3a] border border-[#303644] text-[10px] font-bold text-[#f1f3f8] cursor-pointer"
                      title="Fit 100%"
                    >
                      4K
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={20}
                  max={250}
                  value={Math.round((clip?.scale ?? 1) * 100)}
                  onChange={(e) =>
                    clip &&
                    onUpdateVisualClip(clip.id, {
                      scale: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full"
                />
              </div>

              {/* Rotation */}
              <div className="flex items-center justify-between gap-1.5 text-[11px]">
                <span className="text-[#8b93a5] shrink-0">Rotation</span>
                <div className="flex items-center gap-1 flex-1 justify-end min-w-0">
                  <button
                    type="button"
                    onClick={() =>
                      clip &&
                      onUpdateVisualClip(clip.id, {
                        rotation: ((clip.rotation - 90 + 540) % 360) - 180,
                      })
                    }
                    className="p-1 rounded bg-[#21252e] border border-[#303644] text-[#8b93a5] hover:text-white cursor-pointer"
                    title="Rotate -90°"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                  </button>
                  <input
                    aria-label="Rotation slider"
                    type="range"
                    min={-180}
                    max={180}
                    value={clip?.rotation ?? 0}
                    onChange={(e) =>
                      clip &&
                      onUpdateVisualClip(clip.id, {
                        rotation: Number(e.target.value),
                      })
                    }
                    className="w-16 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      clip &&
                      onUpdateVisualClip(clip.id, {
                        rotation: ((clip.rotation + 90 + 180) % 360) - 180,
                      })
                    }
                    className="p-1 rounded bg-[#21252e] border border-[#303644] text-[#8b93a5] hover:text-white cursor-pointer"
                    title="Rotate +90°"
                  >
                    <RotateCw className="w-2.5 h-2.5" />
                  </button>
                  <input
                    aria-label="Rotation degrees"
                    type="number"
                    min={-180}
                    max={180}
                    value={clip?.rotation ?? 0}
                    onChange={(e) =>
                      clip &&
                      onUpdateVisualClip(clip.id, {
                        rotation: clamp(Number(e.target.value) || 0, -180, 180),
                      })
                    }
                    className="w-10 bg-[#0d0f13] border border-[#262a34] rounded px-1 py-0.5 text-[11px] text-[#f1f3f8] font-mono-num text-right"
                  />
                </div>
              </div>

              {/* Opacity */}
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#8b93a5] shrink-0">Opacity</span>
                <input
                  aria-label="Opacity slider"
                  type="range"
                  min={0}
                  max={100}
                  value={clip?.opacity ?? 100}
                  onChange={(e) =>
                    clip &&
                    onUpdateVisualClip(clip.id, { opacity: Number(e.target.value) })
                  }
                  className="flex-1 min-w-0"
                />
                <span className="w-10 bg-[#0d0f13] border border-[#262a34] rounded px-1 py-0.5 text-[10.5px] font-mono-num text-[#f1f3f8] text-right shrink-0">
                  {clip?.opacity ?? 100}%
                </span>
              </div>

              {/* Quick Clip Tools Row + Expandable Advanced Clip Drawer */}
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    clip && onUpdateVisualClip(clip.id, { flipH: !clip.flipH })
                  }
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    clip?.flipH
                      ? 'bg-[#ff4d2e]/20 border-[#ff4d2e] text-white'
                      : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5]'
                  }`}
                >
                  <FlipHorizontal2 className="w-3 h-3" /> Flip H
                </button>
                <button
                  type="button"
                  onClick={() =>
                    clip && onUpdateVisualClip(clip.id, { flipV: !clip.flipV })
                  }
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    clip?.flipV
                      ? 'bg-[#ff4d2e]/20 border-[#ff4d2e] text-white'
                      : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5]'
                  }`}
                >
                  <FlipVertical2 className="w-3 h-3" /> Flip V
                </button>
                <button
                  type="button"
                  onClick={() => clip && onFreezeFrame(clip.id)}
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    clip?.freezeFrame
                      ? 'bg-[#2dd4bf]/20 border-[#2dd4bf] text-white'
                      : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5]'
                  }`}
                >
                  <Snowflake className="w-3 h-3" /> Freeze
                </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!clip) return;
                      onSnapshotUndo?.();
                      onUpdateVisualClip(clip.id, { reversed: !clip.reversed });
                    }}
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                      clip?.reversed
                        ? 'bg-[#ff9340]/20 border-[#ff9340] text-[#ff9340]'
                        : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5]'
                    }`}
                  >
                    Reverse
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!clip) return;
                      onSnapshotUndo?.();
                      const normT = selectedClipRange
                        ? clamp(
                            (currentTime - selectedClipRange.a) / Math.max(0.1, selectedClipRange.d),
                            0,
                            1
                          )
                        : 0;
                      const existing = clip.keyframes || [];
                      const nextKf = {
                        id: 'kf_' + Date.now().toString(36),
                        t: Number(normT.toFixed(3)),
                        scale: clip.scale,
                        posX: clip.posX || 0,
                        posY: clip.posY || 0,
                        rotation: clip.rotation || 0,
                        opacity: clip.opacity ?? 100,
                      };
                      const filtered = existing.filter((k) => Math.abs(k.t - normT) >= 0.04);
                      onUpdateVisualClip(clip.id, {
                        keyframes: [...filtered, nextKf].sort((a, b) => a.t - b.t),
                      });
                    }}
                    title="Add animation keyframe at playhead"
                    className="px-1.5 py-0.5 rounded border bg-[#0d0f13] border-[#262a34] hover:border-[#ff9340] text-[10px] font-semibold text-[#ff9340] cursor-pointer"
                  >
                    ◆ KF ({clip?.keyframes?.length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTab('anim')}
                    className="px-1.5 py-0.5 rounded bg-[#21252e] border border-[#303644] text-[10px] font-semibold text-[#5ce1e6] cursor-pointer"
                  >
                    Animate
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenAdvancedClip((v) => !v)}
                    className="ml-auto px-1.5 py-0.5 rounded bg-[#21252e] border border-[#303644] text-[10px] font-semibold text-[#ff9340] cursor-pointer"
                  >
                    {openAdvancedClip ? 'Less' : 'More'}
                  </button>
              </div>

              {openAdvancedClip && clip && (
                <div className="p-2 rounded-lg bg-[#0d0f13] border border-[#262a34] space-y-2 text-[10px]">
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="text-[#8b93a5]">
                      Duration (s)
                      <input
                        type="number"
                        min={0.3}
                        step={0.1}
                        value={Number(clip.dur.toFixed(1))}
                        onChange={(e) =>
                          onUpdateVisualClip(clip.id, {
                            dur: Math.max(0.3, Number(e.target.value) || 2),
                          })
                        }
                        className="w-full bg-[#191c22] border border-[#262a34] rounded px-1.5 py-1 text-xs text-[#f1f3f8] font-mono-num"
                      />
                    </label>
                    <label className="text-[#8b93a5]">
                      Motion
                      <select
                        value={clip.fx}
                        onChange={(e) =>
                          onUpdateVisualClip(clip.id, { fx: e.target.value })
                        }
                        className="w-full bg-[#191c22] border border-[#262a34] rounded px-1.5 py-1 text-[11px] text-[#f1f3f8]"
                      >
                        <option value="auto">Auto</option>
                        {MOTION_PRESETS.map(([id, lbl]) => (
                          <option key={id} value={id}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[#8b93a5]">
                      Transition
                      <select
                        value={clip.tr}
                        onChange={(e) =>
                          onUpdateVisualClip(clip.id, { tr: e.target.value })
                        }
                        className="w-full bg-[#191c22] border border-[#262a34] rounded px-1.5 py-1 text-[11px] text-[#f1f3f8]"
                      >
                        <option value="auto">Auto</option>
                        {TRANSITION_PRESETS.map(([id, lbl]) => (
                          <option key={id} value={id}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[#8b93a5]">
                      Clip Filter
                      <select
                        value={clip.filter}
                        onChange={(e) =>
                          onUpdateVisualClip(clip.id, { filter: e.target.value })
                        }
                        className="w-full bg-[#191c22] border border-[#262a34] rounded px-1.5 py-1 text-[11px] text-[#f1f3f8]"
                      >
                        <option value="inherit">Master</option>
                        {Object.entries(COLOR_FILTERS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateVisualClip(clip.id, {
                          track: clip.track === 0 ? 1 : 0,
                          scale: clip.track === 0 ? 0.38 : 1,
                        })
                      }
                      className="px-2 py-1 rounded bg-[#191c22] border border-[#262a34] text-[#2dd4bf] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Layers className="w-3 h-3" />
                      <span>{clip.track === 0 ? 'Send to V2 PiP' : 'Move to V1 Main'}</span>
                    </button>

                    <label className="flex items-center gap-1 text-[#f1f3f8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={clip.chromaKey.enabled}
                        onChange={(e) =>
                          onUpdateVisualClip(clip.id, {
                            chromaKey: {
                              ...clip.chromaKey,
                              enabled: e.target.checked,
                            },
                          })
                        }
                        className="accent-[#ff4d2e]"
                      />
                      <span>Chroma Key</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="text-[#8b93a5]">
                      Blur ({clip.blur}px)
                      <input
                        type="range"
                        min={0}
                        max={20}
                        value={clip.blur}
                        onChange={(e) =>
                          onUpdateVisualClip(clip.id, { blur: Number(e.target.value) })
                        }
                        className="w-full"
                      />
                    </label>
                    <label className="text-[#8b93a5]">
                      Sharpen ({clip.sharpen}%)
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={clip.sharpen}
                        onChange={(e) =>
                          onUpdateVisualClip(clip.id, { sharpen: Number(e.target.value) })
                        }
                        className="w-full"
                      />
                    </label>
                    <label className="text-[#8b93a5]">
                      Stabilize ({clip.stabilize || 0}%)
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={clip.stabilize || 0}
                        onChange={(e) =>
                          onUpdateVisualClip(clip.id, { stabilize: Number(e.target.value) })
                        }
                        className="w-full"
                      />
                    </label>
                    <label className="text-[#8b93a5]">
                      Crop Zoom ({Math.round((clip.crop?.w ?? 1) * 100)}%)
                      <input
                        type="range"
                        min={30}
                        max={100}
                        value={Math.round((clip.crop?.w ?? 1) * 100)}
                        onChange={(e) => {
                          const w = Number(e.target.value) / 100;
                          const margin = (1 - w) / 2;
                          onUpdateVisualClip(clip.id, {
                            crop: { x: margin, y: margin, w, h: w },
                          });
                        }}
                        className="w-full"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* SECTION 2: Speed (Curve Editor | Normal Speed) */}
        <div className="px-2.5 py-2 space-y-1.5">
          <button
            type="button"
            onClick={() => setOpenSpeed((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-bold text-[#f1f3f8] cursor-pointer"
          >
            <span className="flex items-center gap-1">
              {openSpeed ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#8b93a5]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[#8b93a5]" />
              )}
              Speed
            </span>
          </button>

          {openSpeed && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-[#0d0f13] border border-[#262a34]">
                <button
                  type="button"
                  onClick={() =>
                    clip &&
                    onUpdateVisualClip(clip.id, {
                      speedMode: 'curve',
                      speedCurve:
                        clip.speedCurve && clip.speedCurve.length >= 2
                          ? clip.speedCurve
                          : DEFAULT_CURVE,
                    })
                  }
                  className={`py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    clip?.speedMode === 'curve'
                      ? 'bg-[#21252e] text-[#f1f3f8]'
                      : 'text-[#8b93a5] hover:text-[#f1f3f8]'
                  }`}
                >
                  Curve Editor
                </button>
                <button
                  type="button"
                  onClick={() =>
                    clip && onUpdateVisualClip(clip.id, { speedMode: 'normal' })
                  }
                  className={`py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    clip?.speedMode !== 'curve'
                      ? 'bg-[#21252e] text-[#f1f3f8]'
                      : 'text-[#8b93a5] hover:text-[#f1f3f8]'
                  }`}
                >
                  Normal Speed
                </button>
              </div>

              {clip?.speedMode === 'curve' ? (
                <div className="space-y-1.5">
                  <svg
                    ref={curveSvgRef}
                    viewBox="0 0 240 88"
                    className="w-full h-20 bg-[#0d0f13] border border-[#262a34] rounded-md touch-none"
                  >
                    <line x1="0" y1="62" x2="240" y2="62" stroke="#262a34" strokeDasharray="3 3" />
                    <line x1="0" y1="30" x2="240" y2="30" stroke="#1c1f26" />
                    <text x="6" y="59" fill="#8b93a5" fontSize="8">1.0x</text>
                    <polyline
                      fill="none"
                      stroke="#2dd4bf"
                      strokeWidth="2"
                      points={polylineStr}
                    />
                    {curvePts.map((pt, i) => {
                      const cx = 10 + pt.t * 220;
                      const cy = 78 - clamp((pt.v - 0.1) / 7.9, 0, 1) * 68;
                      return (
                        <circle
                          key={i}
                          cx={cx}
                          cy={cy}
                          r={5}
                          fill="#ff9340"
                          stroke="#ffffff"
                          strokeWidth={1.5}
                          className="cursor-ns-resize"
                          onPointerDown={(e) => startCurvePointDrag(i, e)}
                        />
                      );
                    })}
                  </svg>
                  <div className="flex flex-wrap gap-1">
                    {SPEED_CURVE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          clip &&
                          onUpdateVisualClip(clip.id, {
                            speedMode: 'curve',
                            speedCurve: preset.points.map((p) => ({ ...p })),
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-[#21252e] hover:bg-[#2a2f3a] border border-[#303644] text-[10px] text-[#f1f3f8] cursor-pointer"
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      aria-label="Playback speed"
                      type="range"
                      min={0.1}
                      max={8}
                      step={0.05}
                      value={clip?.speed ?? 1}
                      onChange={(e) =>
                        clip &&
                        onUpdateVisualClip(clip.id, {
                          speed: Number(e.target.value),
                        })
                      }
                      className="flex-1"
                    />
                    <span className="w-10 bg-[#0d0f13] border border-[#262a34] rounded px-1 py-0.5 text-[10.5px] font-mono-num text-[#f1f3f8] text-right">
                      {(clip?.speed ?? 1).toFixed(1)}x
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {[0.2, 0.5, 1, 2, 4, 8].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() =>
                          clip && onUpdateVisualClip(clip.id, { speed: spd })
                        }
                        className={`py-0.5 rounded text-[10px] font-mono-num border cursor-pointer ${
                          Math.abs((clip?.speed ?? 1) - spd) < 0.05
                            ? 'bg-[#2dd4bf]/20 border-[#2dd4bf] text-[#2dd4bf]'
                            : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5]'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* SECTION 3: Color Grading + Gradient Sliders + Interactive RGB Color Wheel */}
        <div className="px-2.5 py-2 space-y-1.5">
          <button
            type="button"
            onClick={() => setOpenColor((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-bold text-[#f1f3f8] cursor-pointer"
          >
            <span className="flex items-center gap-1">
              {openColor ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#8b93a5]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[#8b93a5]" />
              )}
              Color Grading
            </span>
          </button>

          {openColor && (
            <div className="space-y-1">
              {(
                [
                  ['exposure', 'Exposure', -60, 60, clip?.exposure ?? 0, 'linear-gradient(90deg,#1f2937,#4b5563,#9ca3af)'],
                  ['contrast', 'Contrast', -60, 80, clip?.contrast ?? 0, 'linear-gradient(90deg,#1f2937,#4b5563,#9ca3af)'],
                  ['saturation', 'Saturation', -100, 100, clip?.saturation ?? 0, 'linear-gradient(90deg,#4b5563,#a16207,#ef4444,#ec4899)'],
                  ['highlights', 'Highlights', -100, 100, clip?.highlights ?? 0, 'linear-gradient(90deg,#334155,#64748b,#cbd5e1)'],
                  ['shadows', 'Shadows', -100, 100, clip?.shadows ?? 0, 'linear-gradient(90deg,#0f172a,#334155,#64748b)'],
                  ['temperature', 'Temp', -100, 100, clip?.temperature ?? 0, 'linear-gradient(90deg,#2563eb,#64748b,#f59e0b)'],
                  ['tint', 'Tint', -100, 100, clip?.tint ?? 0, 'linear-gradient(90deg,#10b981,#64748b,#ec4899)'],
                ] as const
              ).map(([field, label, min, max, val, bg]) => (
                <div
                  key={field}
                  className="grid grid-cols-[58px_1fr_36px] items-center gap-1.5 text-[10.5px]"
                >
                  <span className="text-[#8b93a5] truncate">{label}</span>
                  <input
                    aria-label={label}
                    type="range"
                    min={min}
                    max={max}
                    value={val}
                    onChange={(e) =>
                      clip &&
                      onUpdateVisualClip(clip.id, {
                        [field]: Number(e.target.value),
                      })
                    }
                    style={{ background: bg }}
                    className="w-full rs-slider-gradient"
                  />
                  <span className="bg-[#0d0f13] border border-[#262a34] rounded px-1 py-0.5 text-[10px] font-mono-num text-[#f1f3f8] text-right">
                    {(val / 50).toFixed(2)}
                  </span>
                </div>
              ))}

              {/* Interactive RGB Color Wheel */}
              <div className="pt-1 flex flex-col items-center gap-1">
                <div
                  ref={wheelRef}
                  onPointerDown={handleWheelPointerDown}
                  data-testid="inspector-color-wheel"
                  role="slider"
                  aria-label="Color grading hue and saturation wheel"
                  aria-valuenow={wheelSat}
                  className="relative w-22 h-22 rounded-full cursor-crosshair touch-none shadow-inner border border-[#262a34]"
                  style={{
                    background:
                      'conic-gradient(#ff3b30, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55, #ff3b30)',
                  }}
                >
                  <div
                    className="absolute inset-3.5 rounded-full bg-[#14161b] border border-[#262a34]/70"
                    style={{
                      background:
                        wheelSat > 0
                          ? `radial-gradient(circle, hsla(${wheelHue}, 85%, 52%, ${(
                              wheelSat / 180
                            ).toFixed(2)}) 0%, #14161b 85%)`
                          : '#14161b',
                    }}
                  />
                  <div
                    className="absolute w-3 h-3 -ml-[6px] -mt-[6px] rounded-full border-2 border-white shadow"
                    style={{
                      left: `${puckX}%`,
                      top: `${puckY}%`,
                      backgroundColor:
                        wheelSat > 2 ? `hsl(${wheelHue}, 90%, 55%)` : '#ffffff',
                    }}
                  />
                </div>

                <div className="w-full flex items-center justify-between text-[11px]">
                  <span className="text-[#8b93a5]">Hue/Saturation</span>
                  <div className="flex items-center gap-1.5">
                    {wheelSat > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          clip &&
                          onUpdateVisualClip(clip.id, {
                            colorWheelHue: 0,
                            colorWheelSat: 0,
                          })
                        }
                        className="text-[10px] text-[#8b93a5] hover:text-white underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                    <span className="px-2 py-0.5 rounded bg-[#0d0f13] border border-[#262a34] font-mono-num text-[#f1f3f8]">
                      {wheelSat === 0 ? '0' : `${wheelHue}° / ${wheelSat}%`}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
