import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCheck,
  Crop,
  Film,
  Maximize2,
  Pause,
  Play,
  Plus,
  Ratio,
  RotateCcw,
  RotateCw,
  Scissors,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AspectRatioOption, QualityOption } from '../types/editor';
import type { PreviewOverlayBox } from '../utils/renderer';
import { clamp, formatTimecodeSMPTE } from '../utils/timelineMath';
import type { TimelineSelection } from './Timeline';

interface OverlayTransformPatch {
  x?: number;
  y?: number;
  size?: number;
  rotation?: number;
}

interface PreviewStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  hasMedia: boolean;
  playing: boolean;
  currentTime: number;
  totalDuration: number;
  aspectRatio: AspectRatioOption;
  quality: QualityOption;
  fps: 30 | 60;
  canvasWidth: number;
  canvasHeight: number;
  previewMuted: boolean;
  overlayBoxes?: PreviewOverlayBox[];
  selectedOverlay?: TimelineSelection;
  onSelectOverlay?: (sel: TimelineSelection) => void;
  onUpdateOverlayTransform?: (
    targetType: 'caption' | 'text',
    id: string,
    patch: OverlayTransformPatch
  ) => void;
  onApplyCaptionLayoutToAll?: (captionId: string) => void;
  onSnapshotUndo?: () => void;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  onStepFrame: (deltaFrames: number) => void;
  onQuickImport: () => void;
  onChangeQuality: (q: QualityOption) => void;
  onCycleAspectRatio: () => void;
  onTogglePreviewMute: () => void;
  onSplitAtPlayhead: () => void;
}

const QUALITY_LABELS: Record<QualityOption, string> = {
  '2160': '4K',
  '1080': '1080p',
  '720': '720p',
  '480': '480p',
};

export const PreviewStage: React.FC<PreviewStageProps> = ({
  canvasRef,
  hasMedia,
  playing,
  currentTime,
  totalDuration,
  aspectRatio,
  quality,
  fps,
  canvasWidth,
  canvasHeight,
  previewMuted,
  overlayBoxes = [],
  selectedOverlay = null,
  onSelectOverlay,
  onUpdateOverlayTransform,
  onApplyCaptionLayoutToAll,
  onSnapshotUndo,
  onTogglePlay,
  onSeek,
  onStepFrame,
  onQuickImport,
  onChangeQuality,
  onCycleAspectRatio,
  onTogglePreviewMute,
  onSplitAtPlayhead,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const overlayLayerRef = useRef<HTMLDivElement | null>(null);
  const [showSafeGrid, setShowSafeGrid] = useState(false);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({
    x: false,
    y: false,
  });
  const [appliedAllFlash, setAppliedAllFlash] = useState(false);

  // Measure the actual object-contain content rect inside canvas
  const [contentRect, setContentRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  }>({ left: 0, top: 0, width: 0, height: 0 });

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const measure = () => {
      const cw = cv.clientWidth;
      const ch = cv.clientHeight;
      if (!cw || !ch) return;
      const vidAR = Math.max(0.1, canvasWidth / Math.max(1, canvasHeight));
      const boxAR = cw / ch;
      if (boxAR > vidAR) {
        const h = ch;
        const w = h * vidAR;
        setContentRect({ left: (cw - w) / 2, top: 0, width: w, height: h });
      } else {
        const w = cw;
        const h = w / vidAR;
        setContentRect({ left: 0, top: (ch - h) / 2, width: w, height: h });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(cv);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [canvasRef, canvasWidth, canvasHeight]);

  // Selected visible overlay box on screen
  const selectedBox =
    overlayBoxes.find(
      (b) =>
        selectedOverlay &&
        b.targetType === selectedOverlay.type &&
        b.id === selectedOverlay.id
    ) || null;

  // Ctrl + Mouse Wheel resize for selected preview overlay
  const wheelUndoTimerRef = useRef<number | null>(null);
  const wheelSnapshottedRef = useRef<boolean>(false);

  useEffect(() => {
    const el = overlayLayerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (playing || !hasMedia || !selectedBox || !onUpdateOverlayTransform) return;
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (!wheelSnapshottedRef.current) {
        onSnapshotUndo?.();
        wheelSnapshottedRef.current = true;
      }
      if (wheelUndoTimerRef.current) window.clearTimeout(wheelUndoTimerRef.current);
      wheelUndoTimerRef.current = window.setTimeout(() => {
        wheelSnapshottedRef.current = false;
      }, 420);

      const factor = e.deltaY < 0 ? 1.07 : 0.93;
      const nextSize = Number(clamp(selectedBox.size * factor, 0.02, 0.22).toFixed(4));
      onUpdateOverlayTransform(selectedBox.targetType, selectedBox.id, {
        size: nextSize,
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (wheelUndoTimerRef.current) window.clearTimeout(wheelUndoTimerRef.current);
    };
  }, [hasMedia, onSnapshotUndo, onUpdateOverlayTransform, playing, selectedBox]);

  // Multi-touch Pinch-to-Zoom for selected overlay
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startSize: number;
    targetType: 'caption' | 'text';
    id: string;
    snapshotted: boolean;
  } | null>(null);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (playing || !hasMedia) return;
    activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activeTouchesRef.current.size === 2 && selectedBox) {
      const pts = Array.from(activeTouchesRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (dist > 8) {
        onSnapshotUndo?.();
        pinchStateRef.current = {
          startDist: dist,
          startSize: selectedBox.size,
          targetType: selectedBox.targetType,
          id: selectedBox.id,
          snapshotted: true,
        };
      }
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const pinch = pinchStateRef.current;
    if (pinch && activeTouchesRef.current.size === 2 && onUpdateOverlayTransform) {
      const pts = Array.from(activeTouchesRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / Math.max(10, pinch.startDist);
      const nextSize = Number(clamp(pinch.startSize * ratio, 0.02, 0.22).toFixed(4));
      onUpdateOverlayTransform(pinch.targetType, pinch.id, { size: nextSize });
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activeTouchesRef.current.delete(e.pointerId);
    if (activeTouchesRef.current.size < 2) {
      pinchStateRef.current = null;
    }
  };

  // Drag / Resize / Rotate single-pointer interaction for a specific overlay box
  const startBoxGesture = (
    e: React.PointerEvent,
    box: PreviewOverlayBox,
    mode: 'move' | 'resize' | 'rotate'
  ) => {
    if (playing || !hasMedia || !onUpdateOverlayTransform) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    // Ensure touch pinch still tracks if second finger drops later
    activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    onSelectOverlay?.({ type: box.targetType, id: box.id });

    const layerEl = overlayLayerRef.current;
    if (!layerEl) return;
    const layerRect = layerEl.getBoundingClientRect();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startCx = box.cx;
    const startCy = box.cy;
    const startSize = box.size;
    const startRot = box.rotation;

    const centerClientX = layerRect.left + startCx * layerRect.width;
    const centerClientY = layerRect.top + startCy * layerRect.height;
    const startDist = Math.max(
      14,
      Math.hypot(startClientX - centerClientX, startClientY - centerClientY)
    );
    const startAngle =
      (Math.atan2(startClientY - centerClientY, startClientX - centerClientX) *
        180) /
      Math.PI;

    let snapshotted = false;

    const onMove = (ev: PointerEvent) => {
      // Abort single-pointer drag if user started a 2-finger pinch
      if (pinchStateRef.current || activeTouchesRef.current.size >= 2) {
        return;
      }

      const movedPx = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY);
      if (!snapshotted && movedPx >= 2) {
        onSnapshotUndo?.();
        snapshotted = true;
      }
      if (!snapshotted) return;

      if (mode === 'move') {
        const dxNorm = (ev.clientX - startClientX) / Math.max(1, layerRect.width);
        const dyNorm = (ev.clientY - startClientY) / Math.max(1, layerRect.height);
        let nx = clamp(startCx + dxNorm, 0.04, 0.96);
        let ny = clamp(startCy + dyNorm, 0.04, 0.96);

        // Snap to center axes unless Shift is held
        let snapX = false;
        let snapY = false;
        if (!ev.shiftKey) {
          if (Math.abs(nx - 0.5) < 0.022) {
            nx = 0.5;
            snapX = true;
          }
          if (Math.abs(ny - 0.5) < 0.022) {
            ny = 0.5;
            snapY = true;
          }
        }
        setSnapGuides({ x: snapX, y: snapY });
        onUpdateOverlayTransform(box.targetType, box.id, {
          x: Number(nx.toFixed(4)),
          y: Number(ny.toFixed(4)),
        });
      } else if (mode === 'resize') {
        const curDist = Math.max(
          8,
          Math.hypot(ev.clientX - centerClientX, ev.clientY - centerClientY)
        );
        const ratio = curDist / startDist;
        const nextSize = Number(clamp(startSize * ratio, 0.02, 0.22).toFixed(4));
        onUpdateOverlayTransform(box.targetType, box.id, {
          size: nextSize,
        });
      } else if (mode === 'rotate') {
        const curAngle =
          (Math.atan2(ev.clientY - centerClientY, ev.clientX - centerClientX) *
            180) /
          Math.PI;
        let nextRot = startRot + (curAngle - startAngle);
        // Normalize to -180..180
        while (nextRot > 180) nextRot -= 360;
        while (nextRot < -180) nextRot += 360;
        // Snap lightly to 0, +-45, +-90, +-180
        for (const cardinal of [0, 45, -45, 90, -90, 135, -135, 180, -180]) {
          if (Math.abs(nextRot - cardinal) < 3.5) {
            nextRot = cardinal === -180 ? 180 : cardinal;
            break;
          }
        }
        onUpdateOverlayTransform(box.targetType, box.id, {
          rotation: Math.round(nextRot),
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      activeTouchesRef.current.delete(ev.pointerId);
      setSnapGuides({ x: false, y: false });
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const sliderVal =
    totalDuration > 0 ? Math.round((currentTime / totalDuration) * 1000) : 0;

  const handleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (el.requestFullscreen) {
      void el.requestFullscreen();
    }
  };

  return (
    <section
      ref={stageRef}
      className="flex flex-col justify-between bg-[#14161b] border border-[#262a34] rounded-lg overflow-hidden min-h-0 min-w-0 h-full"
    >
      {/* Top Preview Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#262a34] bg-[#171920] shrink-0">
        <span className="text-[11px] sm:text-xs font-semibold text-[#f1f3f8] whitespace-nowrap truncate">
          Main Preview
        </span>

        <span
          data-testid="preview-timecode"
          className="font-mono-num text-[11px] sm:text-xs font-semibold text-[#f1f3f8] tracking-wider whitespace-nowrap shrink-0"
        >
          {formatTimecodeSMPTE(currentTime, fps)}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          <select
            aria-label="Preview quality"
            value={quality}
            onChange={(e) => onChangeQuality(e.target.value as QualityOption)}
            className="bg-[#21252e] border border-[#303644] rounded-md px-2 py-0.5 text-[11px] font-semibold text-[#f1f3f8] cursor-pointer outline-none"
          >
            <option value="2160">4K</option>
            <option value="1080">1080p</option>
            <option value="720">720p</option>
            <option value="480">480p</option>
          </select>

          <button
            type="button"
            onClick={onTogglePreviewMute}
            title={previewMuted ? 'Unmute preview audio' : 'Mute preview audio'}
            className="p-1.5 rounded-md hover:bg-[#21252e] text-[#8b93a5] hover:text-[#f1f3f8] cursor-pointer"
          >
            {previewMuted ? (
              <VolumeX className="w-3.5 h-3.5 text-[#ff6b6b]" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowSafeGrid((v) => !v)}
            title="Toggle rule-of-thirds safe area guide"
            className={`p-1.5 rounded-md cursor-pointer ${
              showSafeGrid
                ? 'bg-[#ff4d2e]/20 text-[#ff9340]'
                : 'hover:bg-[#21252e] text-[#8b93a5] hover:text-[#f1f3f8]'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onCycleAspectRatio}
            title={`Switch aspect ratio (current: ${aspectRatio})`}
            className="px-1.5 py-1 rounded-md hover:bg-[#21252e] text-[10px] font-mono-num font-semibold text-[#8b93a5] hover:text-[#f1f3f8] inline-flex items-center gap-1 cursor-pointer"
          >
            <Ratio className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{aspectRatio}</span>
          </button>

          <button
            type="button"
            onClick={handleFullscreen}
            title="Fullscreen preview"
            className="p-1.5 rounded-md hover:bg-[#21252e] text-[#8b93a5] hover:text-[#f1f3f8] cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Canvas Viewport + Interactive Direct Editing Overlay */}
      <div className="relative flex-1 min-h-[180px] md:min-h-0 p-2.5 flex items-center justify-center bg-[#090a0e]">
        <div className="relative max-w-full max-h-full w-full h-full flex items-center justify-center">
          <canvas
            ref={canvasRef}
            width={canvasWidth}
            height={canvasHeight}
            className="max-w-full max-h-full w-full h-full object-contain bg-black rounded-md border border-[#262a34]/70"
          />

          {/* Interactive Overlay Layer aligned pixel-for-pixel to active video frame */}
          {hasMedia && !playing && contentRect.width > 20 && (
            <div
              ref={overlayLayerRef}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  onSelectOverlay?.(null);
                }
              }}
              style={{
                left: `${contentRect.left}px`,
                top: `${contentRect.top}px`,
                width: `${contentRect.width}px`,
                height: `${contentRect.height}px`,
              }}
              className="absolute z-20 select-none touch-none"
            >
              {/* Snap-to-center Guidelines */}
              {snapGuides.x && (
                <div className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-[#ff9340] shadow-[0_0_6px_#ff4d2e]" />
              )}
              {snapGuides.y && (
                <div className="pointer-events-none absolute top-1/2 left-0 right-0 h-px -translate-y-1/2 bg-[#ff9340] shadow-[0_0_6px_#ff4d2e]" />
              )}

              {/* Clickable & Draggable Overlay Boxes */}
              {overlayBoxes.map((box) => {
                const isSel =
                  selectedOverlay &&
                  selectedOverlay.type === box.targetType &&
                  selectedOverlay.id === box.id;
                const boxW = Math.max(44, box.w * contentRect.width);
                const boxH = Math.max(28, box.h * contentRect.height);
                const placeToolbarAbove = box.cy > 0.72;

                return (
                  <div
                    key={`${box.targetType}_${box.id}`}
                    data-testid={`preview-overlay-${box.targetType}-${box.id}`}
                    onPointerDown={(e) => startBoxGesture(e, box, 'move')}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectOverlay?.({ type: box.targetType, id: box.id });
                    }}
                    style={{
                      left: `${box.cx * 100}%`,
                      top: `${box.cy * 100}%`,
                      width: `${boxW}px`,
                      height: `${boxH}px`,
                      transform: `translate(-50%, -50%) rotate(${box.rotation}deg)`,
                    }}
                    title={
                      isSel
                        ? 'Drag to move • Corners or Ctrl+Scroll/Pinch to resize'
                        : `Click to select ${box.kind}`
                    }
                    className={`absolute rounded touch-none transition-colors ${
                      isSel
                        ? 'border-2 border-[#ff9340] bg-[#ff9340]/5 cursor-move z-30 shadow-[0_0_0_1px_rgba(0,0,0,0.65)]'
                        : 'border border-dashed border-transparent hover:border-[#ff9340]/60 cursor-pointer z-20'
                    }`}
                  >
                    {isSel && (
                      <>
                        {/* Rotate Stem + Handle */}
                        <div
                          onPointerDown={(e) => startBoxGesture(e, box, 'rotate')}
                          title="Drag to rotate"
                          className="absolute -top-8 left-1/2 -translate-x-1/2 flex flex-col items-center cursor-grab active:cursor-grabbing touch-none"
                        >
                          <span className="w-5 h-5 rounded-full bg-[#14161b] border-2 border-[#ff9340] text-white grid place-items-center shadow hover:scale-110 transition-transform">
                            <RotateCw className="w-2.5 h-2.5 text-[#ff9340]" />
                          </span>
                          <span className="w-0.5 h-3 bg-[#ff9340]" />
                        </div>

                        {/* 4 Corner Resize Handles */}
                        {(
                          [
                            ['nw', '-top-1.5 -left-1.5 cursor-nwse-resize'],
                            ['ne', '-top-1.5 -right-1.5 cursor-nesw-resize'],
                            ['sw', '-bottom-1.5 -left-1.5 cursor-nesw-resize'],
                            ['se', '-bottom-1.5 -right-1.5 cursor-nwse-resize'],
                          ] as const
                        ).map(([corner, cls]) => (
                          <span
                            key={corner}
                            onPointerDown={(e) => startBoxGesture(e, box, 'resize')}
                            title="Drag corner to resize"
                            className={`absolute w-3.5 h-3.5 rounded-sm bg-white border-2 border-[#ff4d2e] shadow touch-none hover:scale-110 transition-transform ${cls}`}
                          />
                        ))}

                        {/* Quick Floating Toolbar */}
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            transform: `translateX(-50%) rotate(${-box.rotation}deg)`,
                          }}
                          className={`absolute left-1/2 ${
                            placeToolbarAbove ? '-top-14' : '-bottom-9'
                          } flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#14161b]/95 border border-[#303644] shadow-lg whitespace-nowrap z-40`}
                        >
                          <span className="text-[9.5px] font-mono-num font-bold text-[#f1f3f8]">
                            {Math.round(box.size * 100)}%
                            {box.rotation !== 0 ? ` · ${box.rotation}°` : ''}
                          </span>

                          {box.targetType === 'caption' && onApplyCaptionLayoutToAll && (
                            <button
                              type="button"
                              onClick={() => {
                                onApplyCaptionLayoutToAll(box.id);
                                setAppliedAllFlash(true);
                                window.setTimeout(() => setAppliedAllFlash(false), 1200);
                              }}
                              className="px-1.5 py-0.5 rounded bg-[#ff4d2e] hover:brightness-110 text-white text-[9.5px] font-bold inline-flex items-center gap-0.5 cursor-pointer"
                              title="Apply this caption's position, size, and rotation to all captions"
                            >
                              <CheckCheck className="w-2.5 h-2.5" />
                              <span>
                                {appliedAllFlash ? 'Applied!' : 'Apply to all captions'}
                              </span>
                            </button>
                          )}

                          {(box.rotation !== 0 || Math.abs(box.cx - 0.5) > 0.01) &&
                            onUpdateOverlayTransform && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSnapshotUndo?.();
                                  onUpdateOverlayTransform(box.targetType, box.id, {
                                    x: 0.5,
                                    rotation: 0,
                                  });
                                }}
                                title="Reset center & angle"
                                className="p-0.5 rounded hover:bg-[#21252e] text-[#8b93a5] hover:text-white cursor-pointer"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                              </button>
                            )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {showSafeGrid && hasMedia && (
            <div className="pointer-events-none absolute inset-4 border border-dashed border-[#ff9340]/45 rounded">
              <div className="absolute left-1/3 top-0 bottom-0 border-l border-[#ff9340]/25" />
              <div className="absolute left-2/3 top-0 bottom-0 border-l border-[#ff9340]/25" />
              <div className="absolute top-1/3 left-0 right-0 border-t border-[#ff9340]/25" />
              <div className="absolute top-2/3 left-0 right-0 border-t border-[#ff9340]/25" />
            </div>
          )}

          {!hasMedia && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6 bg-black/70 rounded-md">
              <div className="w-12 h-12 rounded-2xl bg-[#191c22] border border-[#262a34] grid place-items-center text-[#ff9340]">
                <Film className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#f1f3f8]">
                  Main Video Preview
                </p>
                <p className="text-xs text-[#8b93a5] mt-1">
                  Import car photos, videos, voice-over, or music to begin editing.
                </p>
              </div>
              <button
                type="button"
                onClick={onQuickImport}
                className="px-4 py-2 rounded-lg bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110 transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>Add Photos &amp; Media</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Seek Bar + Transport Bar */}
      <div className="px-3 py-1.5 border-t border-[#262a34] bg-[#171920] space-y-1 shrink-0">
        <input
          type="range"
          min={0}
          max={1000}
          value={sliderVal}
          onChange={(e) => {
            if (totalDuration > 0) {
              onSeek((Number(e.target.value) / 1000) * totalDuration);
            }
          }}
          aria-label="Preview seek bar"
          className="w-full cursor-pointer rs-seek-slider"
        />

        <div className="flex items-center justify-between gap-2">
          {/* Left Timecode + Quality Badge */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono-num text-[11px] text-[#f1f3f8] whitespace-nowrap">
              {formatTimecodeSMPTE(currentTime, fps)}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#21252e] border border-[#303644] text-[10px] font-bold text-[#8b93a5] font-mono-num">
              {QUALITY_LABELS[quality]}
            </span>
          </div>

          {/* Centered Transport Controls */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onSeek(0)}
              disabled={playing || !hasMedia}
              title="Jump to start"
              className="p-1.5 rounded-md text-[#8b93a5] hover:text-[#f1f3f8] hover:bg-[#21252e] disabled:opacity-40 cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onStepFrame(-1)}
              disabled={playing || !hasMedia}
              title="Previous frame"
              className="p-1.5 rounded-md text-[#8b93a5] hover:text-[#f1f3f8] hover:bg-[#21252e] disabled:opacity-40 cursor-pointer"
            >
              <StepBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              title={playing ? 'Pause (Space)' : 'Play (Space)'}
              aria-label={playing ? 'Pause' : 'Play'}
              className="w-8 h-7 rounded-md hover:bg-[#21252e] text-white grid place-items-center cursor-pointer transition-colors"
            >
              {playing ? (
                <Pause className="w-4 h-4 text-white fill-white" />
              ) : (
                <Play className="w-4 h-4 text-white fill-white" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onStepFrame(1)}
              disabled={playing || !hasMedia}
              title="Next frame"
              className="p-1.5 rounded-md text-[#8b93a5] hover:text-[#f1f3f8] hover:bg-[#21252e] disabled:opacity-40 cursor-pointer"
            >
              <StepForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onSeek(totalDuration)}
              disabled={playing || !hasMedia}
              title="Jump to end"
              className="p-1.5 rounded-md text-[#8b93a5] hover:text-[#f1f3f8] hover:bg-[#21252e] disabled:opacity-40 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Right Utilities */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline font-mono-num text-[11px] text-[#8b93a5]">
              / {formatTimecodeSMPTE(totalDuration, fps)}
            </span>
            <button
              type="button"
              onClick={onSplitAtPlayhead}
              disabled={!hasMedia}
              title="Split clip at playhead (S)"
              className="p-1.5 rounded-md hover:bg-[#21252e] text-[#8b93a5] hover:text-[#f1f3f8] disabled:opacity-40 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
