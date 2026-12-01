import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Copy,
  Magnet,
  Maximize2,
  MousePointer2,
  MoveHorizontal,
  Plus,
  Redo2,
  Scissors,
  Shuffle,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AudioClip,
  AudioTrackConfig,
  CaptionItem,
  ComputedTimelineClip,
  TextOverlayItem,
  TimelineToolMode,
  VisualClip,
} from '../types/editor';
import { mediaRegistry } from '../utils/mediaRegistry';
import { clamp, formatTimecodeSMPTE } from '../utils/timelineMath';

export type TimelineSelection =
  | { type: 'visual'; id: string }
  | { type: 'caption'; id: string }
  | { type: 'text'; id: string }
  | { type: 'audio'; id: string }
  | null;

interface TimelineProps {
  v1Timeline: ComputedTimelineClip[];
  v2Overlays: VisualClip[];
  textOverlays: TextOverlayItem[];
  captions: CaptionItem[];
  audioClips: AudioClip[];
  audioTracks: [AudioTrackConfig, AudioTrackConfig, AudioTrackConfig];
  beatMarkers?: number[];
  totalDuration: number;
  currentTime: number;
  fps: 30 | 60;
  zoomPps: number;
  snapEnabled: boolean;
  toolMode: TimelineToolMode;
  selection: TimelineSelection;
  canUndo: boolean;
  canRedo: boolean;
  onChangeToolMode: (mode: TimelineToolMode) => void;
  onChangeZoom: (pps: number) => void;
  onToggleSnap: () => void;
  onFitView: (viewportWidth: number) => void;
  onSeek: (t: number) => void;
  onSelect: (sel: TimelineSelection, openPanel?: boolean) => void;
  onOpenTransitionForClip: (clipId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSplit: () => void;
  onSplitAtTime: (t: number, target: TimelineSelection) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onShuffle: () => void;
  onAddMedia: () => void;
  onAddTextAtPlayhead: () => void;
  onReorderV1: (fromIndex: number, toIndex: number) => void;
  onMoveClipTrack: (clipId: string, targetTrack: 0 | 1, startTime?: number) => void;
  onResizeVisualClip: (clipId: string, newDur: number, newStart?: number) => void;
  onUpdateCaptionTiming: (capId: string, a: number, b: number) => void;
  onUpdateTextTiming: (txtId: string, start: number, end: number) => void;
  onUpdateAudioTiming: (audId: string, startOffset: number, dur: number) => void;
  onToggleAudioTrackMute: (trackIdx: 0 | 1 | 2) => void;
  onToggleAudioTrackSolo: (trackIdx: 0 | 1 | 2) => void;
  onSnapshotBeforeDrag: () => void;
}

const AudioWaveformCanvas: React.FC<{
  assetId: string;
  widthPx: number;
  color: string;
}> = ({ assetId, widthPx, color }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const asset = mediaRegistry.getAsset(assetId);
    const peaks = asset?.peaks;
    const w = Math.max(20, Math.min(2000, Math.round(widthPx)));
    const h = 26;
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (!peaks || !peaks.length) return;
    ctx.fillStyle = color;
    const bars = Math.max(8, Math.floor(w / 3));
    for (let i = 0; i < bars; i++) {
      const pIdx = Math.min(
        peaks.length - 1,
        Math.floor((i / bars) * peaks.length)
      );
      const amp = Math.max(0.14, peaks[pIdx]);
      const bh = Math.round(amp * (h - 4));
      ctx.fillRect(i * 3, (h - bh) / 2, 2, bh);
    }
  }, [assetId, widthPx, color]);

  return (
    <canvas
      ref={ref}
      className="absolute inset-0 w-full h-full opacity-70 pointer-events-none"
    />
  );
};

export const Timeline: React.FC<TimelineProps> = ({
  v1Timeline,
  v2Overlays,
  textOverlays,
  captions,
  audioClips,
  audioTracks,
  beatMarkers = [],
  totalDuration,
  currentTime,
  fps,
  zoomPps,
  snapEnabled,
  toolMode,
  selection,
  canUndo,
  canRedo,
  onChangeToolMode,
  onChangeZoom,
  onToggleSnap,
  onFitView,
  onSeek,
  onSelect,
  onOpenTransitionForClip,
  onUndo,
  onRedo,
  onSplit,
  onSplitAtTime,
  onDuplicate,
  onDelete,
  onShuffle,
  onAddMedia,
  onAddTextAtPlayhead,
  onReorderV1,
  onMoveClipTrack,
  onResizeVisualClip,
  onUpdateCaptionTiming,
  onUpdateTextTiming,
  onUpdateAudioTiming,
  onToggleAudioTrackMute,
  onToggleAudioTrackSolo,
  onSnapshotBeforeDrag,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const draggingPlayheadRef = useRef(false);
  const dragClipIdRef = useRef<string | null>(null);
  const dragV1IndexRef = useRef<number | null>(null);
  const [viewportW, setViewportW] = useState<number>(720);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setViewportW(el.clientWidth);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const D = Math.max(totalDuration, 5);
  const MID_ZOOM = 40;
  const MAX_ZOOM = 240;
  const minZoomPps = clamp(
    Number(((viewportW - 60) / D).toFixed(2)),
    0.25,
    18
  );

  const sliderFromZoom = (pps: number): number => {
    const z = clamp(pps, minZoomPps, MAX_ZOOM);
    if (z <= MID_ZOOM) {
      const denom = Math.log(MID_ZOOM / minZoomPps);
      if (denom <= 0.0001) return 0.5;
      return 0.5 * (Math.log(z / minZoomPps) / denom);
    }
    const denom = Math.log(MAX_ZOOM / MID_ZOOM);
    return 0.5 + 0.5 * (Math.log(z / MID_ZOOM) / denom);
  };

  const zoomFromSlider = (u: number): number => {
    const t = clamp(u, 0, 1);
    if (t <= 0.5) {
      return minZoomPps * Math.pow(MID_ZOOM / minZoomPps, t / 0.5);
    }
    return MID_ZOOM * Math.pow(MAX_ZOOM / MID_ZOOM, (t - 0.5) / 0.5);
  };

  const zoomPpsRef = useRef(zoomPps);
  zoomPpsRef.current = zoomPps;
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const pendingCenterZoomRef = useRef(false);

  const applyZoomAnchored = (nextPps: number) => {
    const clamped = Number(clamp(nextPps, minZoomPps, MAX_ZOOM).toFixed(3));
    pendingCenterZoomRef.current = true;
    onChangeZoom(clamped);
  };

  const applyZoomAnchoredRef = useRef(applyZoomAnchored);
  applyZoomAnchoredRef.current = applyZoomAnchored;

  useLayoutEffect(() => {
    if (!pendingCenterZoomRef.current) return;
    pendingCenterZoomRef.current = false;
    const el = scrollRef.current;
    if (!el) return;
    const targetScroll = currentTimeRef.current * zoomPps - el.clientWidth / 2;
    el.scrollLeft = Math.max(0, targetScroll);
  }, [zoomPps]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let pinchDist0 = 0;
    let pinchZoom0 = zoomPpsRef.current;

    const getPinchDist = (touches: TouchList): number =>
      Math.hypot(
        touches[0].clientX - touches[1].clientX,
        touches[0].clientY - touches[1].clientY
      );

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
        applyZoomAnchoredRef.current(zoomPpsRef.current * factor);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchDist0 = getPinchDist(e.touches);
        pinchZoom0 = zoomPpsRef.current;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchDist0 > 10) {
        e.preventDefault();
        const ratio = getPinchDist(e.touches) / pinchDist0;
        applyZoomAnchoredRef.current(pinchZoom0 * ratio);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchDist0 = 0;
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, []);

  const sliderU = sliderFromZoom(zoomPps);
  const rulerSpan = Math.max(D, Math.ceil((viewportW - 40) / Math.max(0.25, zoomPps)));
  const widthPx = Math.max(viewportW - 4, Math.ceil(D * zoomPps) + 56);
  const minSecPerTick = 84 / Math.max(0.25, zoomPps);
  const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const stepSec =
    TICK_STEPS.find((s) => s >= minSecPerTick) ??
    Math.ceil(minSecPerTick / 60) * 60;

  const snapPoints: number[] = [0, currentTime];
  v1Timeline.forEach((x) => {
    snapPoints.push(x.a, x.b);
  });
  v2Overlays.forEach((o) => {
    snapPoints.push(o.startTime, o.startTime + o.dur);
  });
  textOverlays.forEach((t) => {
    snapPoints.push(t.start, t.end);
  });
  captions.forEach((c) => {
    snapPoints.push(c.a, c.b);
  });
  audioClips.forEach((a) => {
    snapPoints.push(a.startOffset, a.startOffset + a.dur);
  });

  const applySnap = (valSec: number, excludeSec?: number): number => {
    if (!snapEnabled) return Math.max(0, valSec);
    const threshold = 10 / zoomPps;
    let best = valSec;
    let bestDist = threshold;
    for (const pt of snapPoints) {
      if (excludeSec !== undefined && Math.abs(pt - excludeSec) < 0.001) continue;
      const dist = Math.abs(valSec - pt);
      if (dist < bestDist) {
        bestDist = dist;
        best = pt;
      }
    }
    const grid = Math.round(valSec * 2) / 2;
    if (Math.abs(valSec - grid) < threshold * 0.5 && best === valSec) {
      best = grid;
    }
    return Math.max(0, Number(best.toFixed(2)));
  };

  const lastDragMovedRef = useRef(false);

  const clientXToTime = (clientX: number): number => {
    const el = scrollRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const xInScroll = clientX - rect.left - el.clientLeft + el.scrollLeft;
    return clamp(
      xInScroll / Math.max(0.25, zoomPps),
      0,
      Math.max(0.1, totalDuration)
    );
  };

  const startPlayheadDrag = (e: React.PointerEvent, allowFromTrackBg = false) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (allowFromTrackBg) {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-clip-item="true"], button, input')) {
        return;
      }
    }
    e.preventDefault();
    e.stopPropagation();
    draggingPlayheadRef.current = true;
    onSeek(clientXToTime(e.clientX));
    const onMove = (ev: PointerEvent) => {
      if (!draggingPlayheadRef.current) return;
      onSeek(clientXToTime(ev.clientX));
    };
    const onUp = () => {
      draggingPlayheadRef.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startEdgeDrag = (
    e: React.PointerEvent,
    initialStart: number,
    initialEnd: number,
    mode: 'l' | 'r' | 'move',
    onApply: (nextStart: number, nextEnd: number) => void
  ) => {
    if (toolMode === 'razor') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    let snapshotted = false;
    lastDragMovedRef.current = false;

    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - x0) < 3 && !snapshotted) return;
      if (!snapshotted) {
        snapshotted = true;
        lastDragMovedRef.current = true;
        onSnapshotBeforeDrag();
      }
      const dt = (ev.clientX - x0) / zoomPps;
      const len = Math.max(0.25, initialEnd - initialStart);
      if (mode === 'move') {
        const rawStart = Math.max(0, initialStart + dt);
        const snapped = applySnap(rawStart, initialStart);
        onApply(snapped, snapped + len);
      } else if (mode === 'l') {
        const rawStart = clamp(initialStart + dt, 0, initialEnd - 0.25);
        const snapped = clamp(applySnap(rawStart, initialStart), 0, initialEnd - 0.25);
        onApply(snapped, initialEnd);
      } else {
        const rawEnd = Math.max(initialStart + 0.25, initialEnd + dt);
        const snapped = Math.max(initialStart + 0.25, applySnap(rawEnd, initialEnd));
        onApply(initialStart, snapped);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const rulerTicks: number[] = [];
  for (let s = 0; s <= rulerSpan; s += stepSec) {
    rulerTicks.push(s);
  }

  const sfxCount = audioClips.filter((a) => a.track === 2).length;
  const visibleAudioTracks = sfxCount > 0 ? ([0, 1, 2] as const) : ([0, 1] as const);

  return (
    <section className="bg-[#14161b] border border-[#262a34] rounded-lg px-2.5 py-1.5 min-w-0 h-full flex flex-col select-none">
      {/* Timeline Toolbar matching CapCut reference: Undo / Redo / Delete | Razor / Select / Trim | Add | Magnet + Zoom */}
      <div className="flex items-center gap-1 flex-wrap mb-1.5 shrink-0">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          className="p-1.5 rounded-md bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] disabled:opacity-35 cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          className="p-1.5 rounded-md bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] disabled:opacity-35 cursor-pointer"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={!selection}
          title="Delete selected (Del)"
          className="p-1.5 rounded-md bg-[#21252e] hover:bg-[#2a1717] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] disabled:opacity-35 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5 text-[#ff6b6b]" />
        </button>

        <div className="h-4 w-px bg-[#262a34] mx-0.5" />

        {/* Razor, Select, Trim tool modes */}
        <button
          type="button"
          onClick={() => {
            if (toolMode === 'razor') {
              onChangeToolMode('select');
            } else {
              onChangeToolMode('razor');
            }
          }}
          title="Razor tool (click any clip to split, or press S)"
          className={`px-1.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
            toolMode === 'razor'
              ? 'bg-[#2a2f3a] border-[#3d4454] text-[#ff9340]'
              : 'bg-transparent hover:bg-[#21252e] border-transparent text-[#c8cedb]'
          }`}
        >
          <Scissors className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Razor</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeToolMode('select')}
          title="Select tool (V)"
          className={`px-1.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
            toolMode === 'select'
              ? 'bg-[#2a2f3a] border-[#3d4454] text-[#f1f3f8]'
              : 'bg-transparent hover:bg-[#21252e] border-transparent text-[#c8cedb]'
          }`}
        >
          <MousePointer2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Select</span>
        </button>

        <button
          type="button"
          onClick={() =>
            onChangeToolMode(toolMode === 'trim' ? 'select' : 'trim')
          }
          title="Trim handles mode"
          className={`px-1.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
            toolMode === 'trim'
              ? 'bg-[#2a2f3a] border-[#3d4454] text-[#ff9340]'
              : 'bg-transparent hover:bg-[#21252e] border-transparent text-[#c8cedb]'
          }`}
        >
          <MoveHorizontal className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Trim</span>
        </button>

        <div className="h-4 w-px bg-[#262a34] mx-0.5 hidden lg:block" />

        <button
          type="button"
          onClick={onSplit}
          title="Split at current playhead (S)"
          className="hidden 2xl:inline-flex px-1.5 py-1 rounded-md bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-[11px] font-medium text-[#f1f3f8] items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <span>Split</span>
        </button>

        <button
          type="button"
          onClick={onDuplicate}
          disabled={!selection}
          title="Duplicate selected (Ctrl+D)"
          className="p-1.5 rounded-md bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] disabled:opacity-35 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onShuffle}
          title="Shuffle camera moves and transitions"
          className="p-1.5 rounded-md bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] cursor-pointer"
        >
          <Shuffle className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onAddMedia}
          className="px-2 py-1 rounded-md bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3 h-3" />
          <span>Media</span>
        </button>

        <button
          type="button"
          onClick={onAddTextAtPlayhead}
          title="Add text overlay at playhead"
          className="px-2 py-1 rounded-md bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-[11px] font-medium text-[#f1f3f8] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3 h-3 text-[#2dd4bf]" />
          <span>Text</span>
        </button>

        {/* Right Controls: Magnet, Fit, Zoom -, Slider, Zoom + */}
        <div className="ml-auto flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleSnap}
            title="Toggle Magnetic Snap"
            className={`px-1.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              snapEnabled
                ? 'bg-[#2a2f3a] border-[#3d4454] text-[#2dd4bf]'
                : 'bg-[#21252e] border-[#262a34] text-[#8b93a5]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Magnet</span>
          </button>

          <button
            type="button"
            onClick={() => onFitView(scrollRef.current?.clientWidth || 600)}
            title="Fit timeline in view"
            className="p-1.5 rounded-md bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <div className="flex items-center gap-1 text-[11px] text-[#8b93a5]">
            <button
              type="button"
              onClick={() => applyZoomAnchored(zoomFromSlider(sliderU - 0.08))}
              title="Zoom out"
              className="p-1 rounded hover:bg-[#21252e] text-[#8b93a5] hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="hidden 2xl:inline">Zoom</span>
            <input
              aria-label="Timeline zoom"
              type="range"
              min={0}
              max={1000}
              value={Math.round(sliderU * 1000)}
              onChange={(e) =>
                applyZoomAnchored(zoomFromSlider(Number(e.target.value) / 1000))
              }
              onDoubleClick={() => applyZoomAnchored(MID_ZOOM)}
              title="Zoom out (left) / Default (middle) / Zoom in (right)"
              className="w-16 sm:w-24 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => applyZoomAnchored(zoomFromSlider(sliderU + 0.08))}
              title="Zoom in"
              className="p-1 rounded hover:bg-[#21252e] text-[#8b93a5] hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Multi-Track Grid (fills timeline pane and scrolls internally) */}
      <div className="flex gap-1.5 flex-1 min-h-0 overflow-y-auto items-start">
        {/* Track Labels Column */}
        <div className="flex-none w-16 sm:w-[76px] flex flex-col shrink-0">
          <div className="h-[22px]" />
          {v2Overlays.length > 0 && (
            <div className="h-[34px] my-[2px] text-[10px] text-[#8b93a5] flex items-center px-1.5 bg-[#14161b] border border-[#262a34]/60 rounded-md">
              <span>V2 PiP</span>
            </div>
          )}
          <div className="h-[52px] my-[2px] text-[11px] text-[#f1f3f8] font-semibold flex items-center px-1.5 bg-[#14161b] border border-[#262a34]/60 rounded-md">
            <span>Video</span>
          </div>
          {visibleAudioTracks.map((trIdx) => {
            const cfg = audioTracks[trIdx];
            const label = trIdx === 0 ? 'Voice' : trIdx === 1 ? 'Music' : 'SFX';
            const color =
              trIdx === 0
                ? 'text-[#6ce69c]'
                : trIdx === 1
                ? 'text-[#2ec4b6]'
                : 'text-[#5ce1e6]';
            return (
              <div
                key={trIdx}
                className="h-[32px] my-[2px] text-[10px] flex items-center justify-between px-1 bg-[#14161b] border border-[#262a34]/60 rounded-md"
              >
                <span className={`${color} truncate`}>{label}</span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleAudioTrackMute(trIdx)}
                    title="Mute track"
                    className={`p-0.5 rounded cursor-pointer ${
                      cfg.muted ? 'text-[#ff6b6b]' : 'text-[#8b93a5] hover:text-white'
                    }`}
                  >
                    {cfg.muted ? (
                      <VolumeX className="w-3 h-3" />
                    ) : (
                      <Volume2 className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleAudioTrackSolo(trIdx)}
                    title="Solo track"
                    className={`px-1 rounded text-[9px] font-bold cursor-pointer ${
                      cfg.solo
                        ? 'bg-[#ff9340] text-black'
                        : 'text-[#8b93a5] hover:text-white'
                    }`}
                  >
                    S
                  </button>
                </div>
              </div>
            );
          })}
          <div className="h-[26px] my-[2px] text-[10px] text-[#a78bfa] flex items-center px-1.5 bg-[#14161b] border border-[#262a34]/60 rounded-md">
            Text
          </div>
          <div className="h-[26px] my-[2px] text-[10px] text-[#d08bff] flex items-center px-1.5 bg-[#14161b] border border-[#262a34]/60 rounded-md">
            Captions
          </div>
        </div>

        {/* Scrollable Track Area */}
        <div
          ref={scrollRef}
          className={`flex-1 overflow-x-auto relative bg-[#0d0f13] border border-[#262a34] rounded-lg touch-pan-x ${
            toolMode === 'razor' ? 'cursor-crosshair' : ''
          }`}
        >
          <div
            onPointerDown={(e) => startPlayheadDrag(e, true)}
            style={{ minWidth: '100%', width: `${widthPx}px` }}
            className="relative"
          >
            {/* SMPTE Time Ruler */}
            <div
              onPointerDown={(e) => startPlayheadDrag(e, false)}
              className="h-[22px] relative border-b border-[#262a34] cursor-ew-resize bg-[#171920]"
            >
              {rulerTicks.map((s) => (
                <div
                  key={s}
                  style={{ left: `${s * zoomPps}px` }}
                  className="absolute top-0 bottom-0 border-l border-[#262a34] pl-1 text-[9px] font-mono-num text-[#8b93a5] pointer-events-none flex items-center"
                >
                  {formatTimecodeSMPTE(s, fps)}
                </div>
              ))}
            </div>

            {/* Optional V2 Overlay / PiP Track */}
            {v2Overlays.length > 0 && (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const clipId = dragClipIdRef.current;
                  if (clipId) {
                    const tDrop = applySnap(clientXToTime(e.clientX));
                    onMoveClipTrack(clipId, 1, tDrop);
                    dragClipIdRef.current = null;
                  }
                }}
                className="relative h-[34px] my-[2px] bg-[#111318]"
              >
                {v2Overlays.map((ov) => {
                  const isSel = selection?.type === 'visual' && selection.id === ov.id;
                  const asset = mediaRegistry.getAsset(ov.assetId);
                  return (
                    <div
                      key={ov.id}
                      data-clip-item="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!lastDragMovedRef.current) {
                          onSeek(clientXToTime(e.clientX));
                        }
                        onSelect({ type: 'visual', id: ov.id }, false);
                      }}
                      onPointerDown={(e) =>
                        startEdgeDrag(
                          e,
                          ov.startTime,
                          ov.startTime + ov.dur,
                          'move',
                          (ns, ne) => onResizeVisualClip(ov.id, ne - ns, ns)
                        )
                      }
                      style={{
                        left: `${ov.startTime * zoomPps}px`,
                        width: `${Math.max(24, ov.dur * zoomPps - 2)}px`,
                      }}
                      className={`absolute top-0.5 bottom-0.5 rounded-md bg-[#204b69] border text-[10px] font-bold text-white px-4 flex items-center justify-between overflow-hidden cursor-grab ${
                        isSel || toolMode === 'trim'
                          ? 'border-[#ff9340] ring-1 ring-[#ff9340] z-10'
                          : 'border-[#3b7ca8]'
                      }`}
                    >
                      <span
                        onPointerDown={(e) =>
                          startEdgeDrag(
                            e,
                            ov.startTime,
                            ov.startTime + ov.dur,
                            'l',
                            (ns, ne) => onResizeVisualClip(ov.id, ne - ns, ns)
                          )
                        }
                        className="absolute left-0 top-0 bottom-0 w-3 cursor-ew-resize bg-black/35 hover:bg-[#ff9340] touch-none"
                      />
                      <span className="truncate">PiP · {asset?.name || ov.name}</span>
                      <span
                        onPointerDown={(e) =>
                          startEdgeDrag(
                            e,
                            ov.startTime,
                            ov.startTime + ov.dur,
                            'r',
                            (ns, ne) => onResizeVisualClip(ov.id, ne - ns, ns)
                          )
                        }
                        className="absolute right-0 top-0 bottom-0 w-3 cursor-ew-resize bg-black/35 hover:bg-[#ff9340] touch-none"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {/* V1 Main Video / Photo Track + Transition Connectors */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const clipId = dragClipIdRef.current;
                if (clipId && dragV1IndexRef.current === null) {
                  onMoveClipTrack(clipId, 0);
                  dragClipIdRef.current = null;
                }
              }}
              className="relative h-[52px] my-[2px] bg-[#111318]"
            >
              {v1Timeline.map((x, idx) => {
                const isSel =
                  selection?.type === 'visual' && selection.id === x.clip.id;
                const asset = mediaRegistry.getAsset(x.clip.assetId);
                const bgStyle =
                  x.clip.kind === 'image' && asset?.url
                    ? { backgroundImage: `url(${asset.url})` }
                    : undefined;
                return (
                  <React.Fragment key={x.clip.id}>
                    <div
                      data-clip-item="true"
                      draggable={toolMode !== 'razor'}
                      onDragStart={() => {
                        dragV1IndexRef.current = x.index;
                        dragClipIdRef.current = x.clip.id;
                      }}
                      onDragEnd={() => {
                        dragV1IndexRef.current = null;
                        dragClipIdRef.current = null;
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (
                          dragV1IndexRef.current !== null &&
                          dragV1IndexRef.current !== x.index
                        ) {
                          onReorderV1(dragV1IndexRef.current, x.index);
                        } else if (dragClipIdRef.current) {
                          onMoveClipTrack(dragClipIdRef.current, 0);
                        }
                        dragV1IndexRef.current = null;
                        dragClipIdRef.current = null;
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        const clickedT = clientXToTime(e.clientX);
                        onSeek(clickedT);
                        if (toolMode === 'razor') {
                          onSplitAtTime(clickedT, { type: 'visual', id: x.clip.id });
                        } else {
                          onSelect({ type: 'visual', id: x.clip.id }, false);
                        }
                      }}
                      style={{
                        left: `${x.a * zoomPps}px`,
                        width: `${Math.max(22, x.d * zoomPps - 3)}px`,
                        ...bgStyle,
                      }}
                      className={`absolute top-0.5 bottom-0.5 rounded-md bg-[#233247] bg-cover bg-center border overflow-hidden ${
                        toolMode === 'razor' ? 'cursor-crosshair' : 'cursor-pointer'
                      } ${
                        isSel
                          ? 'border-[#ff9340] ring-2 ring-[#ff9340] z-10'
                          : toolMode === 'trim'
                          ? 'border-[#5ce1e6]'
                          : 'border-[#3a475f]'
                      }`}
                    >
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/35 pointer-events-none" />
                      <span className="relative z-10 m-1 px-1.5 py-0.5 rounded bg-black/70 inline-block max-w-[calc(100%-1.5rem)] text-[9.5px] font-medium text-white truncate">
                        {x.clip.name}
                      </span>
                      {(x.clip.speed !== 1 || x.clip.reversed || (x.clip.keyframes?.length ?? 0) > 0) && (
                        <span className="absolute left-1 bottom-0.5 z-10 text-[8.5px] font-mono-num bg-black/75 px-1 rounded text-[#ff9340]">
                          {x.clip.reversed ? 'REV ' : ''}
                          {x.clip.speed !== 1 ? `${x.clip.speed.toFixed(1)}x ` : ''}
                          {(x.clip.keyframes?.length ?? 0) > 0 ? `◆${x.clip.keyframes!.length}` : ''}
                        </span>
                      )}
                      <span className="absolute right-4 bottom-0.5 z-10 text-[9px] font-mono-num bg-black/75 px-1 rounded text-white">
                        {x.d.toFixed(1)}s
                      </span>
                      <span
                        onPointerDown={(e) =>
                          startEdgeDrag(e, x.a, x.b, 'r', (_ns, ne) =>
                            onResizeVisualClip(x.clip.id, Math.max(0.3, ne - x.a))
                          )
                        }
                        title="Drag right edge to trim clip duration"
                        className={`absolute right-0 top-0 bottom-0 w-3.5 cursor-ew-resize bg-black/45 hover:bg-[#ff9340] z-20 touch-none flex items-center justify-center ${
                          toolMode === 'trim' ? 'bg-[#ff9340]/60' : ''
                        }`}
                      >
                        <span className="w-0.5 h-4 bg-white/80 rounded-full" />
                      </span>
                    </div>

                    {/* Transition connector badge between adjacent V1 clips */}
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect({ type: 'visual', id: x.clip.id }, false);
                          onOpenTransitionForClip(x.clip.id);
                        }}
                        style={{ left: `${x.a * zoomPps - 9}px` }}
                        title={`Transition: ${x.tr} (click to edit)`}
                        className="absolute top-1/2 -translate-y-1/2 w-[18px] h-[18px] rounded bg-[#21252e] hover:bg-[#ff4d2e] border border-[#262a34] text-white grid place-items-center z-20 cursor-pointer shadow"
                      >
                        <ArrowLeftRight className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </React.Fragment>
                );
              })}

              <button
                type="button"
                onClick={onAddMedia}
                style={{ left: `${(v1Timeline[v1Timeline.length - 1]?.b || 0) * zoomPps + 6}px` }}
                title="Add photos or videos"
                className="absolute top-0.5 bottom-0.5 w-9 rounded-md border border-dashed border-[#262a34] hover:border-[#ff4d2e] text-[#8b93a5] hover:text-white grid place-items-center text-base cursor-pointer"
              >
                +
              </button>
            </div>

            {/* Audio Tracks (A1 Voice, A2 Music, optional A3 SFX) */}
            {visibleAudioTracks.map((trIdx) => {
              const clipsOnTrack = audioClips.filter((a) => a.track === trIdx);
              const bg =
                trIdx === 0
                  ? 'bg-[#174b44]'
                  : trIdx === 1
                  ? 'bg-[#14474f]'
                  : 'bg-[#1c3f59]';
              const border =
                trIdx === 0
                  ? 'border-[#2ec4b6]'
                  : trIdx === 1
                  ? 'border-[#258ea6]'
                  : 'border-[#38bdf8]';
              const waveCol =
                trIdx === 0 ? '#6ee7b7' : trIdx === 1 ? '#5ce1e6' : '#7dd3fc';
              return (
                <div
                  key={trIdx}
                  className="relative h-[32px] my-[2px] bg-[#111318]"
                >
                  {clipsOnTrack.map((a) => {
                    const isSel =
                      selection?.type === 'audio' && selection.id === a.id;
                    const wPx = Math.max(20, a.dur * zoomPps - 2);
                    return (
                      <div
                        key={a.id}
                        data-clip-item="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          const clickedT = clientXToTime(e.clientX);
                          if (!lastDragMovedRef.current) {
                            onSeek(clickedT);
                          }
                          if (toolMode === 'razor') {
                            onSplitAtTime(clickedT, { type: 'audio', id: a.id });
                          } else {
                            onSelect({ type: 'audio', id: a.id }, false);
                          }
                        }}
                        onPointerDown={(e) =>
                          startEdgeDrag(
                            e,
                            a.startOffset,
                            a.startOffset + a.dur,
                            'move',
                            (ns, ne) => onUpdateAudioTiming(a.id, ns, ne - ns)
                          )
                        }
                        style={{
                          left: `${Math.max(0, (a.startOffset + a.delay) * zoomPps)}px`,
                          width: `${wPx}px`,
                        }}
                        className={`absolute top-0.5 bottom-0.5 rounded ${bg} border ${
                          isSel ? 'border-[#ff9340] ring-1 ring-[#ff9340] z-10' : border
                        } overflow-hidden flex items-center px-3 cursor-grab`}
                      >
                        <AudioWaveformCanvas
                          assetId={a.assetId}
                          widthPx={wPx}
                          color={waveCol}
                        />
                        <span className="relative z-10 text-[10px] font-semibold text-white truncate drop-shadow">
                          {a.name}
                        </span>
                        <span
                          onPointerDown={(e) =>
                            startEdgeDrag(
                              e,
                              a.startOffset,
                              a.startOffset + a.dur,
                              'r',
                              (ns, ne) => onUpdateAudioTiming(a.id, ns, ne - ns)
                            )
                          }
                          className="absolute right-0 top-0 bottom-0 w-3 cursor-ew-resize bg-black/35 hover:bg-[#ff9340] z-20 touch-none"
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* T1 Text, Stickers, Car Spec & Speedometer Track */}
            <div className="relative h-[26px] my-[2px] bg-[#111318]">
              {textOverlays.map((txt) => {
                const isSel = selection?.type === 'text' && selection.id === txt.id;
                const label =
                  txt.kind === 'sticker'
                    ? `★ ${txt.text}`
                    : txt.kind === 'carspec'
                    ? `🏎 ${txt.carSpec?.carName || txt.text}`
                    : txt.kind === 'speedometer'
                    ? `⏱ ${txt.speedometer?.targetSpeed || 280} ${txt.speedometer?.unit || 'KM/H'}`
                    : txt.text;
                return (
                  <div
                    key={txt.id}
                    data-clip-item="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!lastDragMovedRef.current) {
                        onSeek(clientXToTime(e.clientX));
                      }
                      onSelect({ type: 'text', id: txt.id }, true);
                    }}
                    onPointerDown={(e) =>
                      startEdgeDrag(e, txt.start, txt.end, 'move', (ns, ne) =>
                        onUpdateTextTiming(txt.id, ns, ne)
                      )
                    }
                    style={{
                      left: `${txt.start * zoomPps}px`,
                      width: `${Math.max(20, (txt.end - txt.start) * zoomPps - 2)}px`,
                    }}
                    className={`absolute top-0.5 bottom-0.5 rounded bg-[#4e3889] border text-[10px] font-semibold text-white px-3 flex items-center truncate cursor-grab ${
                      isSel ? 'border-[#ff9340] ring-1 ring-[#ff9340] z-10' : 'border-[#7c5dfa]'
                    }`}
                  >
                    <span
                      onPointerDown={(e) =>
                        startEdgeDrag(e, txt.start, txt.end, 'l', (ns, ne) =>
                          onUpdateTextTiming(txt.id, ns, ne)
                        )
                      }
                      className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize bg-black/35 hover:bg-[#ff9340] touch-none"
                    />
                    <span className="truncate">{label}</span>
                    <span
                      onPointerDown={(e) =>
                        startEdgeDrag(e, txt.start, txt.end, 'r', (ns, ne) =>
                          onUpdateTextTiming(txt.id, ns, ne)
                        )
                      }
                      className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize bg-black/35 hover:bg-[#ff9340] touch-none"
                    />
                  </div>
                );
              })}
            </div>

            {/* C1 Captions Track (Always visible) */}
            <div className="relative h-[26px] my-[2px] bg-[#111318]">
              {captions.length === 0 ? (
                <div className="h-full px-3 flex items-center text-[9.5px] text-[#8b93a5]/70 italic pointer-events-none">
                  Captions track — generate from voice or add captions in Captions tab
                </div>
              ) : (
                captions.map((c) => {
                  const isSel =
                    selection?.type === 'caption' && selection.id === c.id;
                  return (
                    <div
                      key={c.id}
                      data-clip-item="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!lastDragMovedRef.current) {
                          onSeek(clientXToTime(e.clientX));
                        }
                        onSelect({ type: 'caption', id: c.id }, true);
                      }}
                      onPointerDown={(e) =>
                        startEdgeDrag(e, c.a, c.b, 'move', (ns, ne) =>
                          onUpdateCaptionTiming(c.id, ns, ne)
                        )
                      }
                      style={{
                        left: `${c.a * zoomPps}px`,
                        width: `${Math.max(18, (c.b - c.a) * zoomPps - 2)}px`,
                      }}
                      className={`absolute top-0.5 bottom-0.5 rounded bg-[#4a2a52] border text-[10px] font-semibold text-white px-3 flex items-center truncate cursor-grab ${
                        isSel ? 'border-[#ff9340] ring-1 ring-[#ff9340] z-10' : 'border-[#6d3e79]'
                      }`}
                    >
                      <span
                        onPointerDown={(e) =>
                          startEdgeDrag(e, c.a, c.b, 'l', (ns, ne) =>
                            onUpdateCaptionTiming(c.id, ns, ne)
                          )
                        }
                        className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize bg-black/35 hover:bg-[#ff9340] touch-none"
                      />
                      <span className="truncate">{c.text}</span>
                      <span
                        onPointerDown={(e) =>
                          startEdgeDrag(e, c.a, c.b, 'r', (ns, ne) =>
                            onUpdateCaptionTiming(c.id, ns, ne)
                          )
                        }
                        className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize bg-black/35 hover:bg-[#ff9340] touch-none"
                      />
                    </div>
                  );
                })
              )}
            </div>

            {/* Detected Audio Beat Markers */}
            {beatMarkers.map((bt, bi) => (
              <div
                key={bi}
                style={{ left: `${bt * zoomPps}px` }}
                title={`Audio Beat @ ${bt.toFixed(2)}s`}
                className="absolute top-[22px] bottom-0 w-px bg-[#ffd06b]/45 pointer-events-none z-10"
              />
            ))}

            {/* White CapCut-Style Playhead Needle with Pill Head */}
            <div
              style={{ left: `${currentTime * zoomPps}px` }}
              onPointerDown={(e) => startPlayheadDrag(e, false)}
              className="absolute top-0 bottom-0 w-[2px] bg-white z-30 cursor-ew-resize shadow-[0_0_8px_rgba(255,255,255,0.4)]"
            >
              <div className="w-2.5 h-3.5 -ml-[4px] bg-white rounded-full shadow" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
