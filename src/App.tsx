import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeaderBar } from './components/HeaderBar';
import { IconRail } from './components/IconRail';
import { InspectorPanel } from './components/InspectorPanel';
import { PreviewStage } from './components/PreviewStage';
import { Timeline, type TimelineSelection } from './components/Timeline';
import { AnimationsPanel } from './components/panels/AnimationsPanel';
import { AudioPanel } from './components/panels/AudioPanel';
import { CaptionsPanel } from './components/panels/CaptionsPanel';
import { CarStudioPanel } from './components/panels/CarStudioPanel';
import { ClipEditorPanel } from './components/panels/ClipEditorPanel';
import { EffectsPanel } from './components/panels/EffectsPanel';
import { ExportPanel } from './components/panels/ExportPanel';
import { FiltersPanel } from './components/panels/FiltersPanel';
import { MediaPanel } from './components/panels/MediaPanel';
import { ProjectsPanel } from './components/panels/ProjectsPanel';
import { StickersPanel } from './components/panels/StickersPanel';
import { TemplatesPanel } from './components/panels/TemplatesPanel';
import { TextEffectsPanel } from './components/panels/TextEffectsPanel';
import { TextPanel } from './components/panels/TextPanel';
import { TransitionsPanel } from './components/panels/TransitionsPanel';
import { FirebaseProvider, useFirebase } from './contexts/FirebaseContext';
import {
  STICKERS_LIBRARY,
  createDefaultSettings,
  makeTextStyle,
  type TemplatePreset,
} from './data/presets';
import type {
  AspectRatioOption,
  AudioClip,
  AutoEditStyleId,
  CaptionItem,
  CarSpecConfig,
  ExportedVideoItem,
  ProjectSettings,
  ProjectSnapshot,
  SavedProjectRecord,
  SpeedometerConfig,
  TabId,
  TextOverlayItem,
  TimelineToolMode,
  VisualClip,
} from './types/editor';
import {
  buildWordsForEditedText,
  describeSpeechSources,
  extractTimelineAudioForASR,
  isAbortError,
  transcribeTimelineSpeechWithWhisper,
} from './utils/asr';
import { startAudioSession, type ActiveAudioSession } from './utils/audioEngine';
import { runSmartAutoEdit } from './utils/autoEditor';
import {
  analyzeSubjectFollowPan,
  buildSilenceRemovedAudioClips,
  detectBeatsFromAudioBuffer,
} from './utils/beatDetector';
import {
  inferKind,
  mediaRegistry,
} from './utils/mediaRegistry';
import {
  getActivePreviewOverlayBoxes,
  prepareVideoFramesForTime,
  renderFrame,
} from './utils/renderer';
import {
  captionsToSRT,
  getAssetFromIDB,
  loadLocalPrefs,
  parseSRT,
  saveAssetToIDB,
  saveLocalPrefs,
  saveProjectToIDB,
} from './utils/storage';
import {
  clamp,
  computeCanvasDims,
  computeV1Timeline,
  detectExportFormat,
  formatTime,
  getTotalDuration,
} from './utils/timelineMath';

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

function cloneSnapshot(snap: ProjectSnapshot): ProjectSnapshot {
  return JSON.parse(JSON.stringify(snap)) as ProjectSnapshot;
}

function makeDefaultVisualClip(
  assetId: string,
  name: string,
  kind: 'image' | 'video',
  sourceDuration: number
): VisualClip {
  return {
    id: uid('vc'),
    assetId,
    name,
    kind,
    track: 0,
    startTime: 0,
    dur: kind === 'video' ? Math.min(sourceDuration, 30) : 4,
    inPoint: 0,
    sourceDuration,
    speed: 1,
    speedMode: 'normal',
    reversed: false,
    freezeFrame: false,
    freezeAt: 0,
    fx: 'auto',
    tr: 'auto',
    trDur: 0.6,
    txt: '',
    scale: 1,
    posX: 0,
    posY: 0,
    pipX: 0.78,
    pipY: 0.26,
    rotation: 0,
    flipH: false,
    flipV: false,
    crop: { x: 0, y: 0, w: 1, h: 1 },
    opacity: 100,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    exposure: 0,
    highlights: 0,
    shadows: 0,
    temperature: 0,
    tint: 0,
    colorWheelHue: 0,
    colorWheelSat: 0,
    blur: 0,
    sharpen: 0,
    filter: 'inherit',
    filterStrength: 100,
    effects: [],
    chromaKey: {
      enabled: false,
      color: '#00ff00',
      similarity: 38,
      smoothness: 18,
    },
    volume: 100,
    muted: false,
  };
}

const StudioWorkspace: React.FC = () => {
  const { user, saveProjectToCloud, syncPreferencesToCloud } = useFirebase();

  const [projectId, setProjectId] = useState<string>(() => uid('proj'));
  const [projectCreatedAt, setProjectCreatedAt] = useState<number>(() => Date.now());
  const [visualClips, setVisualClips] = useState<VisualClip[]>([]);
  const [textOverlays, setTextOverlays] = useState<TextOverlayItem[]>([]);
  const [captions, setCaptions] = useState<CaptionItem[]>([]);
  const [audioClips, setAudioClips] = useState<AudioClip[]>([]);
  const [settings, setSettings] = useState<ProjectSettings>(() =>
    createDefaultSettings()
  );
  const [seed, setSeed] = useState<number>(3);

  const [undoStack, setUndoStack] = useState<ProjectSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<ProjectSnapshot[]>([]);

  const [activeTab, setActiveTab] = useState<TabId>('media');
  const [mobilePanelOpen, setMobilePanelOpen] = useState<boolean>(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState<boolean>(false);
  const [selection, setSelection] = useState<TimelineSelection>(null);
  const [toolMode, setToolMode] = useState<TimelineToolMode>('select');
  const [previewMuted, setPreviewMuted] = useState<boolean>(false);

  const [currentTime, setCurrentTime] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [exportProgressPct, setExportProgressPct] = useState<number>(0);
  const [exportedVideos, setExportedVideos] = useState<ExportedVideoItem[]>([]);
  const exportedVideosRef = useRef<ExportedVideoItem[]>([]);
  exportedVideosRef.current = exportedVideos;

  const [zoomPps, setZoomPps] = useState<number>(
    () => loadLocalPrefs().timelineZoom || 40
  );
  const [snapEnabled, setSnapEnabled] = useState<boolean>(
    () => loadLocalPrefs().snapEnabled ?? true
  );
  const [timelineHeight, setTimelineHeight] = useState<number>(() => {
    const saved = loadLocalPrefs().timelineHeight;
    if (saved && saved >= 190) return saved;
    if (typeof window !== 'undefined') {
      return clamp(Math.round(window.innerHeight * 0.35), 210, 440);
    }
    return 290;
  });

  const [statusMessage, setStatusMessage] = useState<string>(
    'Tap Media, add your photos, videos & voice, then press Auto.'
  );
  const [statusError, setStatusError] = useState<boolean>(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [lastSavedLabel, setLastSavedLabel] = useState<string>('');

  const [asrBusy, setAsrBusy] = useState<boolean>(false);
  const [asrProgress, setAsrProgress] = useState<string | null>(null);
  const [asrPercent, setAsrPercent] = useState<number>(0);
  const [asrError, setAsrError] = useState<string | null>(null);
  const [asrWarning, setAsrWarning] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const quickFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingInsertIndexRef = useRef<number | null>(null);
  const playbackRunIdRef = useRef<number>(0);
  const audioSessionRef = useRef<ActiveAudioSession | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const exportCancelledRef = useRef<boolean>(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const autoRunTimerRef = useRef<number | null>(null);
  const asrAbortRef = useRef<AbortController | null>(null);

  const say = useCallback((msg: string, isErr = false) => {
    setStatusMessage(msg);
    setStatusError(isErr);
  }, []);

  const currentSnapshot = useCallback(
    (): ProjectSnapshot => ({
      visualClips,
      textOverlays,
      captions,
      audioClips,
      settings,
      seed,
    }),
    [visualClips, textOverlays, captions, audioClips, settings, seed]
  );

  const pushUndo = useCallback(() => {
    const snap = cloneSnapshot(currentSnapshot());
    setUndoStack((prev) => [...prev.slice(-59), snap]);
    setRedoStack([]);
  }, [currentSnapshot]);

  const applySnapshot = useCallback((snap: ProjectSnapshot) => {
    setVisualClips(snap.visualClips || []);
    setTextOverlays(snap.textOverlays || []);
    setCaptions(snap.captions || []);
    setAudioClips(snap.audioClips || []);
    setSettings(snap.settings || createDefaultSettings());
    setSeed(snap.seed ?? 3);
    setSelection(null);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (!prev.length) return prev;
      const target = prev[prev.length - 1];
      setRedoStack((r) => [...r, cloneSnapshot(currentSnapshot())]);
      applySnapshot(target);
      say('Undid last change.');
      return prev.slice(0, -1);
    });
  }, [applySnapshot, currentSnapshot, say]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (!prev.length) return prev;
      const target = prev[prev.length - 1];
      setUndoStack((u) => [...u, cloneSnapshot(currentSnapshot())]);
      applySnapshot(target);
      say('Redid change.');
      return prev.slice(0, -1);
    });
  }, [applySnapshot, currentSnapshot, say]);

  const v1Timeline = useMemo(
    () => computeV1Timeline(visualClips, audioClips, settings, seed),
    [visualClips, audioClips, settings, seed]
  );

  const v2Overlays = useMemo(
    () => visualClips.filter((c) => c.track === 1),
    [visualClips]
  );

  const totalDuration = useMemo(
    () => getTotalDuration(visualClips, audioClips, settings),
    [visualClips, audioClips, settings]
  );

  const [previewW, previewH] = useMemo(
    () => computeCanvasDims(settings, 720),
    [settings]
  );

  // Sync canvas frame when paused / scrubbing / editing
  useEffect(() => {
    if (playing || exporting) return;
    const cv = canvasRef.current;
    if (!cv) return;
    if (cv.width !== previewW || cv.height !== previewH) {
      cv.width = previewW;
      cv.height = previewH;
    }
    let cancelled = false;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    void (async () => {
      await prepareVideoFramesForTime(currentTime, v1Timeline, v2Overlays);
      if (cancelled) return;
      renderFrame(
        ctx,
        currentTime,
        v1Timeline,
        v2Overlays,
        textOverlays,
        captions,
        settings
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [
    playing,
    exporting,
    previewW,
    previewH,
    currentTime,
    v1Timeline,
    v2Overlays,
    textOverlays,
    captions,
    settings,
  ]);

  /* ---------- Project Save, Load, Recovery ---------- */
  const buildProjectRecord = useCallback((): SavedProjectRecord => {
    const snap = cloneSnapshot(currentSnapshot());
    return {
      id: projectId,
      name: settings.projectName.trim() || 'Untitled Car Reel',
      updatedAt: Date.now(),
      createdAt: projectCreatedAt,
      durationSec: totalDuration,
      clipCount: visualClips.length,
      aspectRatio: settings.aspectRatio,
      templateId: settings.templateId,
      assetManifest: mediaRegistry.getManifest(),
      snapshot: snap,
    };
  }, [
    currentSnapshot,
    projectCreatedAt,
    projectId,
    settings.aspectRatio,
    settings.projectName,
    settings.templateId,
    totalDuration,
    visualClips.length,
  ]);

  const handleSaveProject = useCallback(
    async (alsoCloud = false, silent = false) => {
      const rec = buildProjectRecord();
      try {
        await saveProjectToIDB(rec);
        setLastSavedLabel(
          `Saved ${new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}`
        );
        if (alsoCloud && user) {
          await saveProjectToCloud(rec);
          if (!silent) say('Project saved locally and synced to cloud.');
        } else if (!silent) {
          say('Project saved to browser IndexedDB.');
        }
      } catch (err) {
        if (!silent) {
          say(
            err instanceof Error ? err.message : 'Failed to save project.',
            true
          );
        }
      }
    },
    [buildProjectRecord, saveProjectToCloud, say, user]
  );

  const handleLoadProject = useCallback(
    async (record: SavedProjectRecord) => {
      playbackRunIdRef.current++;
      setPlaying(false);
      setProjectId(record.id);
      setProjectCreatedAt(record.createdAt || Date.now());

      let missingAssets = 0;
      for (const item of record.assetManifest || []) {
        if (mediaRegistry.getAsset(item.id)) continue;
        try {
          const stored = await getAssetFromIDB(item.id);
          if (stored?.blob) {
            await mediaRegistry.registerBlob(
              stored.id,
              stored.blob,
              stored.name,
              stored.kind
            );
          } else {
            missingAssets++;
          }
        } catch {
          missingAssets++;
        }
      }

      applySnapshot(record.snapshot);
      setUndoStack([]);
      setRedoStack([]);
      setCurrentTime(0);

      if (missingAssets > 0) {
        say(
          `Loaded "${record.name}" (${missingAssets} media files exist only on the original device's IndexedDB).`,
          false
        );
      } else {
        say(`Loaded project "${record.name}".`);
      }
    },
    [applySnapshot, say]
  );

  // Release object URLs / cached video elements / active tasks on workspace unmount
  useEffect(() => {
    return () => {
      playbackRunIdRef.current++;
      if (asrAbortRef.current) asrAbortRef.current.abort();
      if (autoRunTimerRef.current) window.clearTimeout(autoRunTimerRef.current);
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
      if (audioSessionRef.current) {
        audioSessionRef.current.stop();
        audioSessionRef.current = null;
      }
      for (const item of exportedVideosRef.current) {
        URL.revokeObjectURL(item.url);
      }
      mediaRegistry.clearAll();
    };
  }, []);

  // Automatic debounced local IndexedDB saving
  useEffect(() => {
    if (!visualClips.length && !audioClips.length && !captions.length && !textOverlays.length) {
      return;
    }
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = window.setTimeout(() => {
      void handleSaveProject(false, true);
    }, 2000);
    return () => {
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, [
    visualClips,
    audioClips,
    captions,
    textOverlays,
    settings,
    handleSaveProject,
  ]);

  /* ---------- Media Import (Preserving Original Import Order) ---------- */
  const handleImportFiles = useCallback(
    async (rawFiles: File[], kindHint?: 'voice' | 'music' | 0 | 1 | 2) => {
      if (!rawFiles.length) return;
      pushUndo();

      // IMPORTANT: Preserve exact order files arrived in FileList / DataTransfer
      const newVisuals: VisualClip[] = [];
      const newAudios: AudioClip[] = [];
      let importedScript = '';
      let importedSrt: CaptionItem[] | null = null;
      let failedCount = 0;

      for (const f of rawFiles) {
        const lower = f.name.toLowerCase();
        try {
          if (lower.endsWith('.srt')) {
            importedSrt = parseSRT(await f.text());
            continue;
          }
          if (f.type.startsWith('text/') || lower.endsWith('.txt')) {
            const t = (await f.text()).trim();
            if (t) importedScript = importedScript ? `${importedScript}\n${t}` : t;
            continue;
          }

          const kind = inferKind(f.type, f.name);
          const assetId = uid('ast');
          const runtime = await mediaRegistry.registerBlob(assetId, f, f.name, kind);

          // Persist binary blob safely in IndexedDB
          try {
            await saveAssetToIDB({
              id: assetId,
              name: f.name,
              mimeType: runtime.mimeType,
              kind: runtime.kind,
              size: f.size,
              blob: f,
              createdAt: Date.now(),
            });
          } catch (quotaErr) {
            say(
              quotaErr instanceof Error
                ? quotaErr.message
                : 'Could not cache asset in IndexedDB.',
              true
            );
          }

          if (runtime.kind === 'image') {
            newVisuals.push(makeDefaultVisualClip(assetId, f.name, 'image', 4));
          } else if (runtime.kind === 'video') {
            newVisuals.push(
              makeDefaultVisualClip(
                assetId,
                f.name,
                'video',
                runtime.duration || 5
              )
            );
          } else if (runtime.kind === 'audio') {
            let track: 0 | 1 | 2 = 0;
            if (typeof kindHint === 'number') track = kindHint;
            else if (kindHint === 'music') track = 1;
            else if (kindHint === 'voice') track = 0;
            else {
              const hasVoiceAlready =
                audioClips.some((a) => a.track === 0) ||
                newAudios.some((a) => a.track === 0);
              track = hasVoiceAlready ? 1 : 0;
            }
            const dur = runtime.duration || 5;
            newAudios.push({
              id: uid('aud'),
              assetId,
              name: f.name,
              track,
              startOffset: 0,
              inPoint: 0,
              dur,
              sourceDuration: dur,
              volume: track === 1 ? 30 : 100,
              fadeIn: track === 1 ? 0.5 : 0.1,
              fadeOut: track === 1 ? 1.5 : 0.2,
              loop: track === 1,
              delay: 0,
              noiseReduction: false,
              muted: false,
            });
          }
        } catch (err) {
          failedCount++;
          console.error('Import error for', f.name, err);
        }
      }

      if (newVisuals.length) {
        const insIdx = pendingInsertIndexRef.current;
        pendingInsertIndexRef.current = null;
        setVisualClips((prev) => {
          if (insIdx !== null && insIdx >= 0 && insIdx <= prev.length) {
            const copy = [...prev];
            copy.splice(insIdx, 0, ...newVisuals);
            return copy;
          }
          return [...prev, ...newVisuals];
        });
      }

      if (newAudios.length) {
        setAudioClips((prev) => [...prev, ...newAudios]);
      }

      if (importedScript) {
        setSettings((prev) => ({
          ...prev,
          script: prev.script ? `${prev.script}\n${importedScript}` : importedScript,
        }));
      }
      if (importedSrt && importedSrt.length) {
        setCaptions(importedSrt);
      }

      if (failedCount > 0) {
        say(
          `Imported media with ${failedCount} unsupported file(s) skipped.`,
          true
        );
      } else {
        say(
          `Imported ${newVisuals.length} visual(s) and ${newAudios.length} audio file(s) in original order.`
        );
      }

      if (settings.autoStartOnDrop && newVisuals.length > 0) {
        if (autoRunTimerRef.current) window.clearTimeout(autoRunTimerRef.current);
        autoRunTimerRef.current = window.setTimeout(() => {
          // Trigger auto-edit shortly after state settles
          document.getElementById('rs-auto-trigger')?.click();
        }, 500);
      }
    },
    [audioClips, pushUndo, say, settings.autoStartOnDrop]
  );

  // Global document drag-drop & paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const fs = Array.from(e.clipboardData?.files || []);
      if (fs.length) {
        e.preventDefault();
        void handleImportFiles(fs);
      }
    };
    const onDragOver = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      const fs = Array.from(e.dataTransfer?.files || []);
      if (fs.length) void handleImportFiles(fs);
    };
    document.addEventListener('paste', onPaste);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
    };
  }, [handleImportFiles]);

  const handlePasteButton = async () => {
    try {
      const items = await navigator.clipboard.read();
      const fs: File[] = [];
      for (const it of items) {
        for (const t of it.types) {
          if (t.startsWith('image/')) {
            const b = await it.getType(t);
            fs.push(
              new File([b], `pasted-${Date.now()}.${t.split('/')[1] || 'png'}`, {
                type: t,
              })
            );
          }
        }
      }
      if (fs.length) await handleImportFiles(fs);
      else say('No image found in clipboard. Copy an image first.', true);
    } catch {
      say('Press Ctrl+V on this page to paste copied photos.', true);
    }
  };

  /* ---------- Playback & Export ---------- */
  const stopPlayback = useCallback(() => {
    playbackRunIdRef.current++;
    if (audioSessionRef.current) {
      audioSessionRef.current.stop();
      audioSessionRef.current = null;
    }
    for (const c of visualClips) {
      if (c.kind === 'video') {
        const vid = mediaRegistry.getOrCreateClipVideo(c.id, c.assetId);
        try {
          vid?.pause();
        } catch {
          // ignore
        }
      }
    }
    setPlaying(false);
  }, [visualClips]);

  const runPlaybackOrExport = useCallback(
    async (record: boolean) => {
      if (playing && !record) {
        stopPlayback();
        return;
      }
      if (playing || exporting) return;
      if (!visualClips.length) {
        say('Add at least one photo or video clip first.', true);
        return;
      }
      if (record && !window.MediaRecorder) {
        say(
          'This browser does not support MediaRecorder video export. Please use Chrome or Edge.',
          true
        );
        return;
      }

      const cv = canvasRef.current;
      if (!cv) return;
      const ctx = cv.getContext('2d');
      if (!ctx) return;

      const runId = ++playbackRunIdRef.current;
      if (record) {
        exportCancelledRef.current = false;
        setExporting(true);
        setExportProgressPct(0);
      } else {
        setPlaying(true);
      }

      try {
        await Promise.allSettled([
          document.fonts.load('700 28px "Plus Jakarta Sans"'),
          document.fonts.load('700 28px "Noto Sans Arabic"'),
        ]);
      } catch {
        // fonts fallback fine
      }

      const [outW, outH] = record
        ? computeCanvasDims(settings)
        : computeCanvasDims(settings, 720);
      cv.width = outW;
      cv.height = outH;

      const D = Math.max(0.5, totalDuration);
      const startAt = record ? 0 : currentTime >= D - 0.1 ? 0 : currentTime;

      const ac = mediaRegistry.getAudioContext();
      await ac.resume();

      const destNode = record ? ac.createMediaStreamDestination() : null;
      const effectiveSettings =
        !record && previewMuted
          ? {
              ...settings,
              audioTracks: settings.audioTracks.map((tr) => ({
                ...tr,
                muted: true,
              })) as ProjectSettings['audioTracks'],
            }
          : settings;
      audioSessionRef.current = startAudioSession(
        ac,
        destNode || ac.destination,
        startAt,
        D,
        audioClips,
        v1Timeline,
        v2Overlays,
        effectiveSettings
      );

      let rec: MediaRecorder | null = null;
      const chunks: Blob[] = [];
      const formatInfo = detectExportFormat();

      if (record && destNode) {
        const stream = cv.captureStream(settings.fps);
        destNode.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
        const bps =
          settings.bitrateMbps && settings.bitrateMbps > 0
            ? clamp(settings.bitrateMbps * 1_000_000, 2_000_000, 60_000_000)
            : clamp(outW * outH * settings.fps * 0.1, 4_000_000, 45_000_000);
        rec = new MediaRecorder(
          stream,
          formatInfo.mimeType
            ? { mimeType: formatInfo.mimeType, videoBitsPerSecond: bps }
            : { videoBitsPerSecond: bps }
        );
        recorderRef.current = rec;
        rec.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };
        rec.onstop = () => {
          recorderRef.current = null;
          if (exportCancelledRef.current) {
            chunks.length = 0;
            setExporting(false);
            setExportProgressPct(0);
            setProgressPct(0);
            say('Export cancelled.');
            return;
          }
          const actualMime = (
            rec?.mimeType ||
            formatInfo.mimeType ||
            'video/webm'
          ).split(';')[0];
          const isRealMp4 = actualMime.includes('mp4');
          const ext = isRealMp4 ? 'mp4' : 'webm';
          const blob = new Blob(chunks, { type: actualMime });
          chunks.length = 0;
          const url = URL.createObjectURL(blob);
          const safeTitle =
            (settings.projectName || 'reelstudio-video')
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, '-')
              .replace(/^-|-$/g, '') || 'reelstudio-video';

          const item: ExportedVideoItem = {
            id: uid('exp'),
            url,
            filename: `${safeTitle}.${ext}`,
            mimeType: actualMime,
            ext,
            duration: D,
            width: outW,
            height: outH,
            sizeBytes: blob.size,
            createdAt: Date.now(),
          };
          setExportedVideos((prev) => [item, ...prev]);
          setExporting(false);
          setExportProgressPct(100);
          setProgressPct(0);
          setActiveTab('exp');
          setMobilePanelOpen(true);
          say(`Export complete! ${item.filename} (${ext.toUpperCase()}) is ready.`);
        };
        rec.start(500);
      }

      const tStartPerf = performance.now();
      const finish = (completed: boolean) => {
        if (audioSessionRef.current) {
          audioSessionRef.current.stop();
          audioSessionRef.current = null;
        }
        setPlaying(false);
        if (rec && rec.state !== 'inactive') {
          if (!completed) exportCancelledRef.current = true;
          window.setTimeout(() => {
            try {
              rec?.stop();
            } catch {
              // ignore
            }
          }, 80);
        } else {
          setProgressPct(0);
          if (completed && !record) setCurrentTime(0);
        }
      };

      const step = () => {
        if (playbackRunIdRef.current !== runId) {
          finish(false);
          return;
        }
        if (record && exportCancelledRef.current) {
          finish(false);
          return;
        }
        const elapsed = (performance.now() - tStartPerf) / 1000;
        const t = startAt + elapsed;
        if (t >= D) {
          renderFrame(
            ctx,
            Math.max(0, D - 0.01),
            v1Timeline,
            v2Overlays,
            textOverlays,
            captions,
            settings
          );
          if (record) {
            setExportProgressPct(100);
            setProgressPct(100);
          }
          finish(true);
          return;
        }

        renderFrame(ctx, t, v1Timeline, v2Overlays, textOverlays, captions, settings);
        setCurrentTime(t);

        if (record) {
          const pct = (t / D) * 100;
          setExportProgressPct(pct);
          setProgressPct(pct);
          say(
            `Exporting ${outW}×${outH} (${formatInfo.container})… ${formatTime(
              t
            )} / ${formatTime(D)} · keep tab active`
          );
        }

        requestAnimationFrame(step);
      };

      requestAnimationFrame(step);
    },
    [
      audioClips,
      captions,
      currentTime,
      exporting,
      playing,
      previewMuted,
      say,
      settings,
      stopPlayback,
      textOverlays,
      totalDuration,
      v1Timeline,
      v2Overlays,
      visualClips.length,
    ]
  );

  const handleCancelExport = () => {
    exportCancelledRef.current = true;
    playbackRunIdRef.current++;
    if (audioSessionRef.current) {
      audioSessionRef.current.stop();
      audioSessionRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
  };

  /* ---------- Editing Operations ---------- */
  const handleApplyTemplate = (tpl: TemplatePreset) => {
    pushUndo();
    setSettings((prev) => ({
      ...prev,
      templateId: tpl.id,
      filter: tpl.fl,
      effectStrength: tpl.ei,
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
      captionStyle: { ...prev.captionStyle, ...makeTextStyle(tpl.ct, true) },
      titleStyle: {
        ...prev.titleStyle,
        ...makeTextStyle(tpl.tt, false),
        anim: tpl.titleAnim,
      },
    }));
    const hasVoice = audioClips.some((a) => a.track === 0);
    setVisualClips((prev) =>
      prev.map((c) => ({
        ...c,
        fx: 'auto',
        tr: 'auto',
        dur: !hasVoice && c.kind !== 'video' ? tpl.sec : c.dur,
      }))
    );
    setSeed(Math.floor(Math.random() * 97));
    say(`Template "${tpl.n}" applied (media, script & manual edits preserved).`);
  };

  const handleRunAutoEdit = async (styleId: AutoEditStyleId) => {
    if (!visualClips.length) {
      say('Add photos or videos first.', true);
      return;
    }
    pushUndo();
    const res = runSmartAutoEdit(styleId, visualClips, audioClips, settings);
    setVisualClips(res.visualClips);
    setSettings(res.settings);
    setSeed(res.seed);
    if (res.captions) {
      setCaptions(res.captions);
    }
    say(res.summary);

    if (res.settings.autoExportAfterEdit) {
      window.setTimeout(() => void runPlaybackOrExport(true), 250);
    }
  };

  const handleCancelGenerateCaptions = useCallback(() => {
    if (asrAbortRef.current) {
      asrAbortRef.current.abort();
      asrAbortRef.current = null;
    }
    setAsrBusy(false);
    setAsrProgress(null);
    setAsrPercent(0);
    setProgressPct(0);
    setAsrError('Caption generation cancelled. Tap Retry to run again.');
    say('Caption generation cancelled.');
  }, [say]);

  const handleGenerateCaptionsFromVoice = async () => {
    if (asrAbortRef.current) {
      asrAbortRef.current.abort();
    }
    const controller = new AbortController();
    asrAbortRef.current = controller;

    setAsrBusy(true);
    setAsrError(null);
    setAsrWarning(null);
    setAsrPercent(4);
    setProgressPct(4);
    setAsrProgress('Analyzing video & voice-over audio tracks…');

    try {
      const extracted = await extractTimelineAudioForASR(
        totalDuration,
        audioClips,
        v1Timeline,
        v2Overlays,
        controller.signal
      );
      setAsrPercent(8);
      setProgressPct(8);
      setAsrProgress(
        `Audio extracted (${extracted.sourceSummary}, ${extracted.duration.toFixed(
          1
        )}s). Preparing Whisper…`
      );

      const result = await transcribeTimelineSpeechWithWhisper(
        extracted.pcm,
        extracted.duration,
        {
          modelSize: settings.asrModel,
          language: settings.asrLang,
          wordsPerCaption: settings.wordsPerCaption,
          sourceSummary: extracted.sourceSummary,
          signal: controller.signal,
          onProgress: (msg, pct) => {
            setAsrProgress(msg);
            setAsrPercent(pct);
            setProgressPct(pct);
          },
        }
      );

      if (controller.signal.aborted) return;

      pushUndo();
      setCaptions(result.captions);
      setAsrProgress(null);
      setAsrPercent(0);
      setProgressPct(0);
      setAsrWarning(result.warning);
      say(
        result.warning
          ? `Generated ${result.captions.length} captions (${result.skippedChunks} chunk skipped).`
          : `Generated ${result.captions.length} captions across full ${extracted.duration.toFixed(
              1
            )}s timeline.`
      );
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        setAsrProgress(null);
        setAsrPercent(0);
        setProgressPct(0);
        setAsrError('Caption generation cancelled. Tap Retry to run again.');
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      setAsrProgress(null);
      setAsrPercent(0);
      setProgressPct(0);
      setAsrError(msg);
      say(msg, true);
    } finally {
      if (asrAbortRef.current === controller) {
        asrAbortRef.current = null;
      }
      setAsrBusy(false);
    }
  };

  const handleSplitCaption = useCallback(
    (id: string) => {
      const idx = captions.findIndex((c) => c.id === id);
      if (idx < 0) return;
      const cap = captions[idx];
      const span = Math.max(0.4, cap.b - cap.a);
      const words =
        cap.words && cap.words.length
          ? cap.words
          : buildWordsForEditedText(cap.text, cap.a, cap.b);

      let partA: CaptionItem;
      let partB: CaptionItem;

      if (words.length >= 2) {
        const splitAtWord = Math.ceil(words.length / 2);
        const firstWords = words.slice(0, splitAtWord);
        const secondWords = words.slice(splitAtWord);
        const splitTime = clamp(
          (firstWords[firstWords.length - 1].b + secondWords[0].a) / 2,
          cap.a + 0.2,
          cap.b - 0.2
        );
        const aEnd = Number(splitTime.toFixed(2));
        partA = {
          id: cap.id,
          text: firstWords.map((w) => w.text).join(' '),
          a: Number(cap.a.toFixed(2)),
          b: aEnd,
          words: firstWords,
        };
        partB = {
          id: uid('cap'),
          text: secondWords.map((w) => w.text).join(' '),
          a: aEnd,
          b: Number(Math.max(aEnd + 0.2, cap.b).toFixed(2)),
          words: secondWords,
        };
      } else {
        const mid = Number((cap.a + span / 2).toFixed(2));
        partA = {
          id: cap.id,
          text: cap.text,
          a: Number(cap.a.toFixed(2)),
          b: mid,
          words: buildWordsForEditedText(cap.text, cap.a, mid),
        };
        partB = {
          id: uid('cap'),
          text: cap.text,
          a: mid,
          b: Number(Math.max(mid + 0.2, cap.b).toFixed(2)),
          words: buildWordsForEditedText(cap.text, mid, Math.max(mid + 0.2, cap.b)),
        };
      }

      pushUndo();
      setCaptions((prev) =>
        prev.flatMap((c) => (c.id === id ? [partA, partB] : [c]))
      );
      setSelection({ type: 'caption', id: partA.id });
      say('Split caption into two timed subtitles.');
    },
    [captions, pushUndo, say]
  );

  const handleMergeCaptionWithNext = useCallback(
    (id: string) => {
      const idx = captions.findIndex((c) => c.id === id);
      if (idx < 0 || idx >= captions.length - 1) return;
      const cur = captions[idx];
      const next = captions[idx + 1];
      const mergedA = Number(Math.min(cur.a, next.a).toFixed(2));
      const mergedB = Number(
        Math.max(mergedA + 0.25, cur.b, next.b).toFixed(2)
      );
      const mergedText = [cur.text.trim(), next.text.trim()]
        .filter(Boolean)
        .join(' ');
      const curWords =
        cur.words && cur.words.length
          ? cur.words
          : buildWordsForEditedText(cur.text, cur.a, cur.b);
      const nextWords =
        next.words && next.words.length
          ? next.words
          : buildWordsForEditedText(next.text, next.a, next.b);
      const merged: CaptionItem = {
        id: cur.id,
        text: mergedText,
        a: mergedA,
        b: mergedB,
        words: [...curWords, ...nextWords],
      };

      pushUndo();
      setCaptions((prev) => {
        const copy = [...prev];
        copy.splice(idx, 2, merged);
        return copy;
      });
      setSelection({ type: 'caption', id: merged.id });
      say('Merged caption with next subtitle.');
    },
    [captions, pushUndo, say]
  );

  const splitClipAtTime = useCallback(
    (splitT: number, targetSelection: TimelineSelection = selection) => {
      if (targetSelection?.type === 'audio') {
        const aud = audioClips.find((a) => a.id === targetSelection.id);
        if (
          aud &&
          splitT > aud.startOffset + 0.15 &&
          splitT < aud.startOffset + aud.dur - 0.15
        ) {
          pushUndo();
          const f = splitT - aud.startOffset;
          const partA: AudioClip = { ...aud, dur: f };
          const partB: AudioClip = {
            ...aud,
            id: uid('aud'),
            startOffset: splitT,
            inPoint: aud.inPoint + f,
            dur: aud.dur - f,
          };
          setAudioClips((prev) =>
            prev.flatMap((x) => (x.id === aud.id ? [partA, partB] : [x]))
          );
          say('Split audio clip cleanly.');
          return;
        }
      }

      const hit =
        targetSelection?.type === 'visual'
          ? v1Timeline.find(
              (x) =>
                x.clip.id === targetSelection.id &&
                splitT > x.a + 0.1 &&
                splitT < x.b - 0.1
            ) || v1Timeline.find((x) => splitT > x.a + 0.1 && splitT < x.b - 0.1)
          : v1Timeline.find((x) => splitT > x.a + 0.1 && splitT < x.b - 0.1);
      if (!hit) {
        say('Click or move the playhead inside a clip to split it.', true);
        return;
      }
      pushUndo();
      const frac = (splitT - hit.a) / hit.d;
      const orig = hit.clip;
      const d1 = Math.max(0.25, orig.dur * frac);
      const d2 = Math.max(0.25, orig.dur - d1);

      const clipA: VisualClip = {
        ...orig,
        dur: d1,
        effects: orig.effects.map((e) => ({ ...e })),
        crop: { ...orig.crop },
        chromaKey: { ...orig.chromaKey },
      };
      const clipB: VisualClip = {
        ...orig,
        id: uid('vc'),
        dur: d2,
        inPoint: orig.kind === 'video' ? orig.inPoint + d1 * orig.speed : 0,
        fx: 'auto',
        tr: 'auto',
        txt: '',
        effects: orig.effects.map((e) => ({ ...e })),
        crop: { ...orig.crop },
        chromaKey: { ...orig.chromaKey },
      };

      setVisualClips((prev) =>
        prev.flatMap((c) => (c.id === orig.id ? [clipA, clipB] : [c]))
      );
      setSelection({ type: 'visual', id: clipA.id });
      say('Split clip cleanly into two independent clips.');
    },
    [audioClips, pushUndo, say, selection, v1Timeline]
  );

  const handleSplitAtPlayhead = useCallback(() => {
    splitClipAtTime(currentTime, selection);
  }, [currentTime, selection, splitClipAtTime]);

  const handleDuplicateSelected = useCallback(() => {
    if (!selection) return;
    pushUndo();
    if (selection.type === 'visual') {
      const orig = visualClips.find((c) => c.id === selection.id);
      if (!orig) return;
      const copy: VisualClip = {
        ...JSON.parse(JSON.stringify(orig)),
        id: uid('vc'),
        startTime: orig.track === 1 ? orig.startTime + orig.dur : 0,
      };
      setVisualClips((prev) => {
        const idx = prev.findIndex((c) => c.id === orig.id);
        const next = [...prev];
        next.splice(idx + 1, 0, copy);
        return next;
      });
      setSelection({ type: 'visual', id: copy.id });
      say('Duplicated clip with independent playback state.');
    } else if (selection.type === 'text') {
      const orig = textOverlays.find((t) => t.id === selection.id);
      if (!orig) return;
      const copy: TextOverlayItem = {
        ...JSON.parse(JSON.stringify(orig)),
        id: uid('txt'),
        start: orig.end,
        end: orig.end + (orig.end - orig.start),
      };
      setTextOverlays((prev) => [...prev, copy]);
      setSelection({ type: 'text', id: copy.id });
    } else if (selection.type === 'caption') {
      const orig = captions.find((c) => c.id === selection.id);
      if (!orig) return;
      const copy: CaptionItem = {
        ...orig,
        id: uid('cap'),
        a: orig.b,
        b: orig.b + (orig.b - orig.a),
      };
      setCaptions((prev) => [...prev, copy]);
      setSelection({ type: 'caption', id: copy.id });
    } else if (selection.type === 'audio') {
      const orig = audioClips.find((a) => a.id === selection.id);
      if (!orig) return;
      const copy: AudioClip = {
        ...orig,
        id: uid('aud'),
        startOffset: orig.startOffset + orig.dur,
      };
      setAudioClips((prev) => [...prev, copy]);
      setSelection({ type: 'audio', id: copy.id });
    }
  }, [audioClips, captions, pushUndo, say, selection, textOverlays, visualClips]);

  const handleDeleteSelected = useCallback(() => {
    if (!selection) return;
    pushUndo();
    if (selection.type === 'visual') {
      mediaRegistry.releaseClipVideo(selection.id);
      setVisualClips((prev) => prev.filter((c) => c.id !== selection.id));
    } else if (selection.type === 'caption') {
      setCaptions((prev) => prev.filter((c) => c.id !== selection.id));
    } else if (selection.type === 'text') {
      setTextOverlays((prev) => prev.filter((t) => t.id !== selection.id));
    } else if (selection.type === 'audio') {
      setAudioClips((prev) => prev.filter((a) => a.id !== selection.id));
    }
    setSelection(null);
    say('Deleted selected item.');
  }, [pushUndo, say, selection]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        /INPUT|TEXTAREA|SELECT/.test(target.tagName) &&
        (target as HTMLInputElement).type !== 'range'
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (k === ' ') {
        e.preventDefault();
        void runPlaybackOrExport(false);
      } else if ((k === 'delete' || k === 'backspace') && selection) {
        e.preventDefault();
        handleDeleteSelected();
      } else if ((e.ctrlKey || e.metaKey) && k === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (k === 'y' || (k === 'z' && e.shiftKey))
      ) {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && k === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
      } else if ((e.ctrlKey || e.metaKey) && k === 's') {
        e.preventDefault();
        void handleSaveProject(!!user, false);
      } else if (k === 's' && !e.ctrlKey && !e.metaKey) {
        handleSplitAtPlayhead();
      } else if (k === 'v' && !e.ctrlKey && !e.metaKey) {
        setToolMode('select');
      } else if (k === 'b' && !e.ctrlKey && !e.metaKey) {
        setToolMode((m) => (m === 'razor' ? 'select' : 'razor'));
      } else if (e.key === 'ArrowLeft' && !playing) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        setCurrentTime((t) => clamp(t - step, 0, Math.max(0, totalDuration)));
      } else if (e.key === 'ArrowRight' && !playing) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        setCurrentTime((t) => clamp(t + step, 0, Math.max(0, totalDuration)));
      } else if (e.key === 'Home' && !playing) {
        e.preventDefault();
        setCurrentTime(0);
      } else if (e.key === 'End' && !playing) {
        e.preventDefault();
        setCurrentTime(Math.max(0, totalDuration));
      } else if (e.key === '=' || e.key === '+') {
        setZoomPps((z) => {
          const next = clamp(Number((z * 1.25).toFixed(2)), 0.25, 240);
          saveLocalPrefs({ timelineZoom: next });
          return next;
        });
      } else if (e.key === '-' || e.key === '_') {
        setZoomPps((z) => {
          const next = clamp(Number((z / 1.25).toFixed(2)), 0.25, 240);
          saveLocalPrefs({ timelineZoom: next });
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    handleDeleteSelected,
    handleDuplicateSelected,
    handleRedo,
    handleSaveProject,
    handleSplitAtPlayhead,
    handleUndo,
    playing,
    runPlaybackOrExport,
    selection,
    totalDuration,
    user,
  ]);

  /* ---------- Render ---------- */
  const selectedVisualId = selection?.type === 'visual' ? selection.id : null;
  const playheadClip =
    v1Timeline.find((x) => currentTime >= x.a && currentTime < x.b)?.clip ||
    visualClips[0] ||
    null;
  const selectedVisualClip =
    visualClips.find((c) => c.id === selectedVisualId) || playheadClip;
  const selectedCaptionId = selection?.type === 'caption' ? selection.id : null;
  const selectedTextId = selection?.type === 'text' ? selection.id : null;
  const selectedAudioId = selection?.type === 'audio' ? selection.id : null;

  const selectedCaptionObj =
    captions.find((c) => c.id === selectedCaptionId) || null;
  const selectedTextObj =
    textOverlays.find((t) => t.id === selectedTextId) || null;
  const selectedAudioObj =
    audioClips.find((a) => a.id === selectedAudioId) || null;

  const selectedClipRange = useMemo(() => {
    if (!selectedVisualClip) return null;
    if (selectedVisualClip.track === 0) {
      const found = v1Timeline.find((x) => x.clip.id === selectedVisualClip.id);
      return found ? { a: found.a, b: found.b, d: found.d } : null;
    }
    return {
      a: selectedVisualClip.startTime,
      b: selectedVisualClip.startTime + selectedVisualClip.dur,
      d: selectedVisualClip.dur,
    };
  }, [selectedVisualClip, v1Timeline]);

  const previewThumbnailUrl = useMemo(() => {
    const target = selectedVisualClip || visualClips.find((c) => c.kind === 'image');
    if (!target || target.kind !== 'image') return undefined;
    return mediaRegistry.getAsset(target.assetId)?.url;
  }, [selectedVisualClip, visualClips]);

  const handleToggleFreezeClip = (id: string) => {
    pushUndo();
    setVisualClips((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const vid = mediaRegistry.getOrCreateClipVideo(c.id, c.assetId);
        const at = vid ? vid.currentTime : c.inPoint;
        return {
          ...c,
          freezeFrame: !c.freezeFrame,
          freezeAt: at,
        };
      })
    );
  };

  /* ---------- Car Studio & Beat Sync Handlers ---------- */
  const handleDetectBeats = useCallback(
    (sensitivity = 0.55): number[] => {
      const rawBeats: number[] = [];
      // Prefer music clips (track 1), then any other audio clips, then unmuted video clips
      const orderedAudios = [
        ...audioClips.filter((a) => a.track === 1 && !a.muted),
        ...audioClips.filter((a) => a.track !== 1 && !a.muted),
      ];
      for (const ac of orderedAudios) {
        const asset = mediaRegistry.getAsset(ac.assetId);
        if (asset?.audioBuffer) {
          rawBeats.push(
            ...detectBeatsFromAudioBuffer(
              asset.audioBuffer,
              ac.startOffset,
              ac.inPoint,
              ac.dur,
              sensitivity
            )
          );
        }
      }
      if (!rawBeats.length) {
        for (const vc of v1Timeline) {
          if (vc.clip.kind === 'video' && !vc.clip.muted) {
            const asset = mediaRegistry.getAsset(vc.clip.assetId);
            if (asset?.audioBuffer) {
              rawBeats.push(
                ...detectBeatsFromAudioBuffer(
                  asset.audioBuffer,
                  vc.a,
                  vc.clip.inPoint,
                  vc.d * (vc.clip.speed || 1),
                  sensitivity
                )
              );
            }
          }
        }
      }

      if (!rawBeats.length) {
        say(
          'No decoded audio track found for beat detection. Import music, voice, or a video with audio first.',
          true
        );
        return [];
      }

      const deduped: number[] = [];
      rawBeats.sort((a, b) => a - b);
      for (const b of rawBeats) {
        if (b >= 0 && b <= totalDuration + 0.1) {
          if (!deduped.length || b - deduped[deduped.length - 1] >= 0.25) {
            deduped.push(Number(b.toFixed(2)));
          }
        }
      }

      pushUndo();
      setSettings((prev) => ({ ...prev, beatMarkers: deduped }));
      say(`Detected ${deduped.length} audio beat markers across the timeline.`);
      return deduped;
    },
    [audioClips, pushUndo, say, totalDuration, v1Timeline]
  );

  const handleApplyPunchZoomOnBeats = useCallback(() => {
    const v1 = visualClips.filter((c) => c.track === 0);
    if (!v1.length) {
      say('Add video or photo clips first.', true);
      return;
    }
    pushUndo();
    setVisualClips((prev) =>
      prev.map((c) => {
        if (c.track !== 0) return c;
        const hasDyn = c.effects.some((e) => e.id === 'dynamicZoom');
        return {
          ...c,
          fx: 'punchZoom',
          effects: hasDyn
            ? c.effects
            : [
                ...c.effects,
                { id: 'dynamicZoom', strength: 75, duration: 0.45, enabled: true },
              ],
        };
      })
    );
    say('Applied punch-zoom beat pulses across main clips.');
  }, [pushUndo, say, visualClips]);

  const handleSplitClipsOnBeats = useCallback(() => {
    const markers = settings.beatMarkers || [];
    if (!markers.length) {
      say('Run Detect Beats first so beat markers appear on the timeline.', true);
      return;
    }
    const nextClips: VisualClip[] = [];
    let splitsMade = 0;

    for (const c of visualClips) {
      if (c.track !== 0) {
        nextClips.push(c);
        continue;
      }
      const entry = v1Timeline.find((x) => x.clip.id === c.id);
      if (!entry) {
        nextClips.push(c);
        continue;
      }
      const interiorBeats = markers.filter(
        (m) => m > entry.a + 0.4 && m < entry.b - 0.4
      );
      if (!interiorBeats.length) {
        nextClips.push(c);
        continue;
      }

      const cutPoints: number[] = [];
      let prevPoint = entry.a;
      for (const m of interiorBeats) {
        if (m - prevPoint >= 0.45 && entry.b - m >= 0.45) {
          cutPoints.push(m);
          prevPoint = m;
        }
      }
      if (!cutPoints.length) {
        nextClips.push(c);
        continue;
      }

      const bounds = [entry.a, ...cutPoints, entry.b];
      let sourceCursor = c.inPoint;
      for (let i = 0; i < bounds.length - 1; i++) {
        const segDur = Number((bounds[i + 1] - bounds[i]).toFixed(2));
        nextClips.push({
          ...JSON.parse(JSON.stringify(c)),
          id: i === 0 ? c.id : uid('vc'),
          dur: Math.max(0.25, segDur),
          inPoint: c.kind === 'video' ? Number(sourceCursor.toFixed(2)) : 0,
          fx: i % 2 === 0 ? 'punchZoom' : 'zoomIn',
          tr: i === 0 ? c.tr : 'flash',
          trDur: 0.25,
        });
        sourceCursor += segDur * (c.speed || 1);
      }
      splitsMade += cutPoints.length;
    }

    if (!splitsMade) {
      say('Clips are already shorter than the beat intervals.', false);
      return;
    }
    pushUndo();
    setVisualClips(nextClips);
    setSelection(null);
    say(`Split timeline clips across ${splitsMade} beat markers.`);
  }, [pushUndo, say, settings.beatMarkers, v1Timeline, visualClips]);

  const handleRemoveSilenceVoice = useCallback(() => {
    const voiceClips = audioClips.filter((a) => a.track === 0 && !a.muted);
    if (!voiceClips.length) {
      say('Import a voice-over on Track A1 first to remove silence.', true);
      return;
    }
    const rebuilt: AudioClip[] = [];
    let removedCount = 0;
    for (const ac of audioClips) {
      if (ac.track !== 0) {
        rebuilt.push(ac);
        continue;
      }
      const asset = mediaRegistry.getAsset(ac.assetId);
      if (!asset?.audioBuffer) {
        rebuilt.push(ac);
        continue;
      }
      const parts = buildSilenceRemovedAudioClips(ac, asset.audioBuffer);
      if (parts.length > 1 || (parts.length === 1 && parts[0].dur < ac.dur - 0.25)) {
        removedCount++;
      }
      rebuilt.push(...parts);
    }
    if (!removedCount) {
      say('No long silent gaps (>0.45s) found in A1 voice-over.');
      return;
    }
    pushUndo();
    setAudioClips(rebuilt);
    say('Removed silent pauses from A1 voice-over tracks.');
  }, [audioClips, pushUndo, say]);

  const handleAutoReframeShorts = useCallback(async () => {
    const v1 = visualClips.filter((c) => c.track === 0);
    pushUndo();
    setSettings((prev) => ({ ...prev, aspectRatio: '9:16' }));
    if (!v1.length) {
      say('Switched canvas to 9:16 Vertical Shorts/Reels format.');
      return;
    }
    say('Analyzing subject motion across clips for 9:16 Auto-Reframe…');
    const updatedMap = new Map<string, number[]>();
    for (const c of v1) {
      try {
        const pan = await analyzeSubjectFollowPan(c, 6);
        updatedMap.set(c.id, pan);
      } catch {
        updatedMap.set(c.id, [0, 0]);
      }
    }
    setVisualClips((prev) =>
      prev.map((c) =>
        updatedMap.has(c.id)
          ? { ...c, subjectFollowPan: updatedMap.get(c.id) }
          : c
      )
    );
    say('Auto-Reframed project to 9:16 with subject-tracking pan.');
  }, [pushUndo, say, visualClips]);

  const handleAddCarSpecCard = useCallback(
    (cfg: CarSpecConfig) => {
      pushUndo();
      const id = uid('spec');
      const a = Number(currentTime.toFixed(1));
      const b = Number((currentTime + 4.2).toFixed(1));
      setTextOverlays((prev) => [
        ...prev,
        {
          id,
          kind: 'carspec',
          text: cfg.carName,
          start: a,
          end: b,
          style: { ...makeTextStyle('bold', false), y: 0.78, x: 0.5 },
          carSpec: { ...cfg },
          clipAnim: {
            inAnim: 'slideLeft',
            inDur: 0.4,
            outAnim: 'fade',
            outDur: 0.35,
            comboAnim: 'none',
            comboIntensity: 50,
            easing: 'easeOut',
          },
        },
      ]);
      setSelection({ type: 'text', id });
      say(`Added "${cfg.carName}" Car Spec card at ${formatTime(a)}.`);
    },
    [currentTime, pushUndo, say]
  );

  const handleAddSpeedometer = useCallback(
    (cfg: SpeedometerConfig) => {
      pushUndo();
      const id = uid('spd');
      const a = Number(currentTime.toFixed(1));
      const b = Number((currentTime + 4.5).toFixed(1));
      setTextOverlays((prev) => [
        ...prev,
        {
          id,
          kind: 'speedometer',
          text: `${cfg.targetSpeed} ${cfg.unit}`,
          start: a,
          end: b,
          style: { ...makeTextStyle('neon', false), x: 0.82, y: 0.76 },
          speedometer: { ...cfg },
          clipAnim: {
            inAnim: 'zoomIn',
            inDur: 0.35,
            outAnim: 'fade',
            outDur: 0.3,
            comboAnim: 'none',
            comboIntensity: 40,
            easing: 'easeOut',
          },
        },
      ]);
      setSelection({ type: 'text', id });
      say(`Added ${cfg.dialStyle} speedometer overlay (${cfg.targetSpeed} ${cfg.unit}).`);
    },
    [currentTime, pushUndo, say]
  );

  const handleAddCarTitle = useCallback(
    (style: 'bold' | 'metallic' | 'neon', text: string) => {
      pushUndo();
      const id = uid('txt');
      const a = Number(currentTime.toFixed(1));
      const b = Number((currentTime + 3.2).toFixed(1));
      setTextOverlays((prev) => [
        ...prev,
        {
          id,
          kind: 'text',
          text,
          start: a,
          end: b,
          style: { ...makeTextStyle(style, false), y: 0.24 },
          clipAnim: {
            inAnim: 'bounce',
            inDur: 0.45,
            outAnim: 'fade',
            outDur: 0.35,
            comboAnim: 'none',
            comboIntensity: 45,
            easing: 'easeOut',
          },
        },
      ]);
      setSelection({ type: 'text', id });
      say(`Added ${style} car title "${text}".`);
    },
    [currentTime, pushUndo, say]
  );

  const startTimelineResize = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      const startY = e.clientY;
      const startH = timelineHeight;
      let latest = startH;

      const onMove = (ev: PointerEvent) => {
        const delta = startY - ev.clientY;
        const maxH = Math.max(250, Math.round(window.innerHeight * 0.58));
        latest = clamp(Math.round(startH + delta), 190, maxH);
        setTimelineHeight(latest);
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        saveLocalPrefs({ timelineHeight: latest });
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [timelineHeight]
  );

  const previewOverlayBoxes = useMemo(() => {
    if (exporting) return [];
    return getActivePreviewOverlayBoxes(
      previewW,
      previewH,
      currentTime,
      textOverlays,
      captions,
      settings
    );
  }, [
    exporting,
    previewW,
    previewH,
    currentTime,
    textOverlays,
    captions,
    settings,
  ]);

  const handleSeekFromTimeline = useCallback(
    (t: number) => {
      if (playing) stopPlayback();
      setCurrentTime(clamp(t, 0, Math.max(0, totalDuration)));
    },
    [playing, stopPlayback, totalDuration]
  );

  const handleUpdateOverlayTransform = useCallback(
    (
      targetType: 'caption' | 'text',
      id: string,
      patch: { x?: number; y?: number; size?: number; rotation?: number }
    ) => {
      if (targetType === 'caption') {
        setCaptions((prev) =>
          prev.map((c) => {
            if (c.id !== id) return c;
            return {
              ...c,
              ...(patch.x !== undefined
                ? { x: Number(clamp(patch.x, 0.04, 0.96).toFixed(4)) }
                : {}),
              ...(patch.y !== undefined
                ? { y: Number(clamp(patch.y, 0.04, 0.96).toFixed(4)) }
                : {}),
              ...(patch.size !== undefined
                ? { size: Number(clamp(patch.size, 0.02, 0.22).toFixed(4)) }
                : {}),
              ...(patch.rotation !== undefined
                ? { rotation: Number(clamp(patch.rotation, -180, 180).toFixed(1)) }
                : {}),
            };
          })
        );
        return;
      }

      setTextOverlays((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          return {
            ...t,
            style: {
              ...t.style,
              ...(patch.x !== undefined
                ? { x: Number(clamp(patch.x, 0.04, 0.96).toFixed(4)) }
                : {}),
              ...(patch.y !== undefined
                ? { y: Number(clamp(patch.y, 0.04, 0.96).toFixed(4)) }
                : {}),
              ...(patch.size !== undefined
                ? { size: Number(clamp(patch.size, 0.02, 0.22).toFixed(4)) }
                : {}),
              ...(patch.rotation !== undefined
                ? { rotation: Number(clamp(patch.rotation, -180, 180).toFixed(1)) }
                : {}),
            },
          };
        })
      );
    },
    []
  );

  const handleApplyCaptionLayoutToAll = useCallback(
    (captionId: string) => {
      const src = captions.find((c) => c.id === captionId);
      const nextX = src?.x ?? settings.captionStyle.x;
      const nextY = src?.y ?? settings.captionStyle.y;
      const nextSize = src?.size ?? settings.captionStyle.size;
      const nextRotation = src?.rotation ?? settings.captionStyle.rotation ?? 0;

      pushUndo();
      setSettings((prev) => ({
        ...prev,
        captionStyle: {
          ...prev.captionStyle,
          x: nextX,
          y: nextY,
          size: nextSize,
          rotation: nextRotation,
        },
      }));
      setCaptions((prev) =>
        prev.map((c) => ({
          ...c,
          x: undefined,
          y: undefined,
          size: undefined,
          rotation: undefined,
        }))
      );
      say('Applied caption position and size to all captions.');
    },
    [captions, pushUndo, say, settings.captionStyle]
  );

  const handleNewProject = () => {
    pushUndo();
    for (const item of exportedVideosRef.current) {
      URL.revokeObjectURL(item.url);
    }
    setExportedVideos([]);
    mediaRegistry.clearAll();
    setProjectId(uid('proj'));
    setProjectCreatedAt(Date.now());
    setVisualClips([]);
    setTextOverlays([]);
    setCaptions([]);
    setAudioClips([]);
    setSettings(createDefaultSettings());
    setCurrentTime(0);
    setSelection(null);
    say('Started a fresh ReelStudio project.');
  };

  const handleSelectTab = (tab: TabId) => {
    if (
      typeof window !== 'undefined' &&
      window.innerWidth < 768 &&
      activeTab === tab &&
      mobilePanelOpen
    ) {
      setMobilePanelOpen(false);
      return;
    }
    setActiveTab(tab);
    setMobilePanelOpen(true);
    setMobileInspectorOpen(false);
  };

  return (
    <div className="h-screen flex flex-col bg-[#0b0c10] text-[#f1f3f8] overflow-hidden">
      <input
        ref={quickFileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*,.mp3,.wav,.m4a,.aac,.ogg,.txt,.srt"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleImportFiles(Array.from(e.target.files));
            e.target.value = '';
          }
        }}
      />

      {/* Hidden trigger for autoStartOnDrop */}
      <button
        id="rs-auto-trigger"
        type="button"
        className="hidden"
        onClick={() => void handleRunAutoEdit(settings.autoEditStyle)}
      />

      <HeaderBar
        projectName={settings.projectName}
        onRenameProject={(projectName) =>
          setSettings((prev) => ({ ...prev, projectName }))
        }
        onImportMedia={() => quickFileInputRef.current?.click()}
        onNewProject={handleNewProject}
        onSaveProject={() => void handleSaveProject(!!user, false)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSplit={handleSplitAtPlayhead}
        onDelete={handleDeleteSelected}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        hasSelection={Boolean(selection)}
        onAutoEdit={() => void handleRunAutoEdit(settings.autoEditStyle)}
        onExport={() => void runPlaybackOrExport(true)}
        onOpenTab={(t) => handleSelectTab(t)}
        onSetAspectRatio={(ar) =>
          setSettings((prev) => ({ ...prev, aspectRatio: ar }))
        }
        aspectRatio={settings.aspectRatio}
        snapEnabled={snapEnabled}
        onToggleSnap={() => {
          setSnapEnabled((prev) => {
            const next = !prev;
            saveLocalPrefs({ snapEnabled: next });
            return next;
          });
        }}
        inspectorOpenMobile={mobileInspectorOpen}
        onToggleInspectorMobile={() => {
          setMobileInspectorOpen((v) => !v);
          setMobilePanelOpen(false);
        }}
        statusMessage={statusMessage}
        statusError={statusError}
        progressPct={progressPct}
        exporting={exporting}
        lastSavedLabel={lastSavedLabel}
      />

      {/* CapCut Desktop Workspace: Top 3-column row + Draggable Divider + Full-width Bottom Timeline */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-[62px] md:pb-0">
        <div className="flex-1 min-h-[180px] flex flex-col md:flex-row gap-1.5 p-1.5 pb-0 overflow-hidden">
          {/* Left Tool Rail */}
          <div className="md:w-[68px] shrink-0 md:h-full">
            <IconRail
              activeTab={activeTab}
              mobilePanelOpen={mobilePanelOpen}
              onSelectTab={handleSelectTab}
            />
          </div>

          {/* Left Sidebar Tool Drawer */}
          <aside
            aria-label="Sidebar Panel"
            className={`
              md:w-[258px] lg:w-[288px] shrink-0 md:static md:flex md:flex-col md:h-full md:min-h-0 md:rounded-lg md:border md:shadow-none
              bg-[#14161b] border-[#262a34] overflow-hidden
              ${
                mobilePanelOpen
                  ? 'fixed left-0 right-0 bottom-[62px] max-h-[54vh] z-35 rounded-t-2xl border-t border-[#262a34] shadow-[0_-12px_30px_rgba(0,0,0,0.65)] flex flex-col'
                  : 'hidden md:flex md:flex-col'
              }
            `}
          >
            <div className="px-3 py-2 border-b border-[#262a34] bg-[#171920] flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-bold text-[#f1f3f8]">Sidebar Panel</span>
              <button
                type="button"
                onClick={() => setMobilePanelOpen(false)}
                className="md:hidden p-1 rounded-md bg-[#21252e] border border-[#303644] text-[#8b93a5]"
                aria-label="Close panel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5">
            {activeTab === 'media' && (
              <MediaPanel
                visualClips={visualClips}
                audioClips={audioClips}
                captions={captions}
                selectedClipId={selectedVisualClip?.id || null}
                totalDuration={totalDuration}
                settings={settings}
                onImportFiles={(files, hint) => void handleImportFiles(files, hint)}
                onPasteFromClipboard={() => void handlePasteButton()}
                onSelectClip={(id) => setSelection({ type: 'visual', id })}
                onSortClipsByName={() => {
                  pushUndo();
                  setVisualClips((prev) =>
                    [...prev].sort((a, b) =>
                      a.name.localeCompare(b.name, undefined, { numeric: true })
                    )
                  );
                  say('Sorted visual clips alphabetically by filename.');
                }}
                onUpdateSettings={(patch) =>
                  setSettings((prev) => ({ ...prev, ...patch }))
                }
                onRunAutoEdit={(st) => void handleRunAutoEdit(st)}
                onOpenTab={handleSelectTab}
              />
            )}

            {activeTab === 'aud' && (
              <AudioPanel
                audioClips={audioClips}
                selectedAudioId={selectedAudioId}
                currentTime={currentTime}
                beatCount={(settings.beatMarkers || []).length}
                settings={settings}
                onImportAudio={(files, track) =>
                  void handleImportFiles(files, track)
                }
                onSelectAudio={(id) => setSelection({ type: 'audio', id })}
                onUpdateAudioClip={(id, patch) =>
                  setAudioClips((prev) =>
                    prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
                  )
                }
                onDetectBeats={(sens) => void handleDetectBeats(sens)}
                onRemoveSilenceVoice={handleRemoveSilenceVoice}
              onSplitAudioClip={(id) => {
                const aud = audioClips.find((a) => a.id === id);
                if (!aud) return;
                const cutAt =
                  currentTime > aud.startOffset + 0.2 &&
                  currentTime < aud.startOffset + aud.dur - 0.2
                    ? currentTime - aud.startOffset
                    : aud.dur / 2;
                pushUndo();
                const partA: AudioClip = { ...aud, dur: cutAt };
                const partB: AudioClip = {
                  ...aud,
                  id: uid('aud'),
                  startOffset: aud.startOffset + cutAt,
                  inPoint: aud.inPoint + cutAt,
                  dur: aud.dur - cutAt,
                };
                setAudioClips((prev) =>
                  prev.flatMap((x) => (x.id === id ? [partA, partB] : [x]))
                );
                say('Split audio clip.');
              }}
              onDeleteAudioClip={(id) => {
                pushUndo();
                setAudioClips((prev) => prev.filter((a) => a.id !== id));
              }}
              onUpdateSettings={(patch) =>
                setSettings((prev) => ({ ...prev, ...patch }))
              }
            />
          )}

          {activeTab === 'txt' && (
            <TextPanel
              settings={settings}
              textOverlays={textOverlays}
              selectedTextId={selectedTextId}
              currentTime={currentTime}
              onUpdateSettings={(patch) =>
                setSettings((prev) => ({ ...prev, ...patch }))
              }
              onAddTextOverlay={(presetText, tplId) => {
                pushUndo();
                const id = uid('txt');
                const builtStyle = tplId
                  ? makeTextStyle(tplId, false)
                  : { ...settings.titleStyle };
                const item: TextOverlayItem = {
                  id,
                  kind: 'text',
                  text: presetText || '700 HP · TWIN-TURBO',
                  start: Number(currentTime.toFixed(1)),
                  end: Number((currentTime + 3).toFixed(1)),
                  style: { ...builtStyle, y: 0.22 },
                };
                setTextOverlays((prev) => [...prev, item]);
                setSelection({ type: 'text', id });
              }}
              onSelectTextOverlay={(id) =>
                setSelection({ type: 'text', id })
              }
              onUpdateTextOverlay={(id, patch) =>
                setTextOverlays((prev) =>
                  prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
                )
              }
              onDeleteTextOverlay={(id) => {
                pushUndo();
                setTextOverlays((prev) => prev.filter((t) => t.id !== id));
              }}
            />
          )}

          {activeTab === 'txtfx' && (
            <TextEffectsPanel
              settings={settings}
              selectedTextOverlay={
                selectedTextObj && selectedTextObj.kind !== 'sticker'
                  ? selectedTextObj
                  : null
              }
              currentTime={currentTime}
              onUpdateSettings={(patch) =>
                setSettings((prev) => ({ ...prev, ...patch }))
              }
              onUpdateTextOverlay={(id, patch) =>
                setTextOverlays((prev) =>
                  prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
                )
              }
              onAddStyledText={(tplId, label) => {
                pushUndo();
                const id = uid('txt');
                const builtStyle = makeTextStyle(tplId, false);
                setTextOverlays((prev) => [
                  ...prev,
                  {
                    id,
                    kind: 'text',
                    text: label,
                    start: Number(currentTime.toFixed(1)),
                    end: Number((currentTime + 3).toFixed(1)),
                    style: { ...builtStyle, y: 0.24 },
                  },
                ]);
                setSelection({ type: 'text', id });
              }}
              onOpenCaptions={() => handleSelectTab('cap')}
            />
          )}

          {activeTab === 'stk' && (
            <StickersPanel
              stickers={textOverlays.filter((t) => t.kind === 'sticker')}
              selectedId={
                selectedTextObj?.kind === 'sticker' ? selectedTextObj.id : null
              }
              currentTime={currentTime}
              onAddSticker={(stickerId) => {
                const def = STICKERS_LIBRARY.find((s) => s.id === stickerId);
                if (!def) return;
                pushUndo();
                const id = uid('stk');
                setTextOverlays((prev) => [
                  ...prev,
                  {
                    id,
                    kind: 'sticker',
                    stickerId,
                    text: def.badge,
                    start: Number(currentTime.toFixed(1)),
                    end: Number((currentTime + 3).toFixed(1)),
                    style: {
                      ...makeTextStyle('modern', false),
                      x: 0.8,
                      y: 0.16,
                      size: 0.055,
                      c1: def.accent,
                    },
                  },
                ]);
                setSelection({ type: 'text', id });
                say(`Added "${def.label}" sticker on Track T1.`);
              }}
              onSelectSticker={(id) => setSelection({ type: 'text', id })}
              onUpdateSticker={(id, patch) =>
                setTextOverlays((prev) =>
                  prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
                )
              }
              onDeleteSticker={(id) => {
                pushUndo();
                setTextOverlays((prev) => prev.filter((t) => t.id !== id));
              }}
            />
          )}

          {activeTab === 'anim' && (
            <AnimationsPanel
              selectedClip={selectedVisualClip}
              selectedClipRange={selectedClipRange}
              selectedText={selectedTextObj}
              currentTime={currentTime}
              onUpdateVisualClip={(clipId, patch) => {
                setVisualClips((prev) =>
                  prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
                );
              }}
              onUpdateText={(txtId, patch) => {
                setTextOverlays((prev) =>
                  prev.map((t) => (t.id === txtId ? { ...t, ...patch } : t))
                );
              }}
              onSeek={(t) => {
                if (!playing) setCurrentTime(clamp(t, 0, Math.max(0, totalDuration)));
              }}
              onSnapshotUndo={pushUndo}
            />
          )}

          {activeTab === 'car' && (
            <CarStudioPanel
              settings={settings}
              selectedClip={selectedVisualClip}
              beatCount={(settings.beatMarkers || []).length}
              hasAnyAudio={
                audioClips.length > 0 ||
                visualClips.some((v) => v.kind === 'video' && !v.muted)
              }
              onUpdateSettings={(patch) =>
                setSettings((prev) => ({ ...prev, ...patch }))
              }
              onUpdateVisualClip={(clipId, patch) => {
                setVisualClips((prev) =>
                  prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
                );
              }}
              onAddCarSpecCard={handleAddCarSpecCard}
              onAddSpeedometer={handleAddSpeedometer}
              onAddCarTitle={handleAddCarTitle}
              onDetectBeats={(sens) => void handleDetectBeats(sens)}
              onApplyPunchZoomOnBeats={handleApplyPunchZoomOnBeats}
              onSplitClipsOnBeats={handleSplitClipsOnBeats}
              onRemoveSilenceVoice={handleRemoveSilenceVoice}
              onAutoReframeShorts={() => void handleAutoReframeShorts()}
              onSnapshotUndo={pushUndo}
            />
          )}

          {activeTab === 'fx' && (
            <EffectsPanel
              selectedClip={selectedVisualClip}
              settings={settings}
              previewImageUrl={previewThumbnailUrl}
              onUpdateClip={(clipId, patch) => {
                pushUndo();
                setVisualClips((prev) =>
                  prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
                );
              }}
              onApplyEffectsToAll={(srcClip) => {
                pushUndo();
                setVisualClips((prev) =>
                  prev.map((c) => ({
                    ...c,
                    effects: srcClip.effects.map((e) => ({ ...e })),
                  }))
                );
                say('Copied clip effects to all clips.');
              }}
              onUpdateSettings={(patch) =>
                setSettings((prev) => ({ ...prev, ...patch }))
              }
            />
          )}

          {activeTab === 'tr' && (
            <TransitionsPanel
              selectedClip={selectedVisualClip}
              settings={settings}
              onUpdateClip={(clipId, patch) => {
                pushUndo();
                setVisualClips((prev) =>
                  prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
                );
              }}
              onApplyTransitionToAll={(trId, dur) => {
                pushUndo();
                setVisualClips((prev) =>
                  prev.map((c) => ({ ...c, tr: trId, trDur: dur }))
                );
                say(`Applied "${trId}" transition to all clips.`);
              }}
              onUpdateSettings={(patch) =>
                setSettings((prev) => ({ ...prev, ...patch }))
              }
            />
          )}

          {activeTab === 'flt' && (
            <FiltersPanel
              selectedClip={selectedVisualClip}
              settings={settings}
              previewImageUrl={previewThumbnailUrl}
              onUpdateClip={(clipId, patch) => {
                pushUndo();
                setVisualClips((prev) =>
                  prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
                );
              }}
              onUpdateSettings={(patch) =>
                setSettings((prev) => ({ ...prev, ...patch }))
              }
              onApplyGradeToAllClips={(src) => {
                pushUndo();
                setVisualClips((prev) =>
                  prev.map((c) => ({
                    ...c,
                    filter: src.filter,
                    filterStrength: src.filterStrength,
                    brightness: src.brightness,
                    contrast: src.contrast,
                    saturation: src.saturation,
                    temperature: src.temperature,
                    tint: src.tint,
                    highlights: src.highlights,
                    shadows: src.shadows,
                    sharpen: src.sharpen,
                    clarity: src.clarity,
                    denoise: src.denoise,
                    vignette: src.vignette,
                    autoEnhance: src.autoEnhance,
                  }))
                );
                say('Applied filter and color grade to all clips.');
              }}
            />
          )}

          {activeTab === 'cap' && (() => {
            const speechInfo = describeSpeechSources(audioClips, v1Timeline, v2Overlays);
            return (
              <CaptionsPanel
                captions={captions}
                selectedCaptionId={selectedCaptionId}
                currentTime={currentTime}
                hasSpeechAudio={speechInfo.hasVoiceOver || speechInfo.hasVideoAudio}
                speechSourceLabel={speechInfo.label}
                settings={settings}
                onUpdateSettings={(patch) =>
                  setSettings((prev) => ({ ...prev, ...patch }))
                }
                onSnapshotUndo={pushUndo}
                onApplyCaptionTemplateToAll={(tpl) => {
                  pushUndo();
                  setSettings((prev) => ({
                    ...prev,
                    karaoke: tpl.karaoke,
                    captionStyle: {
                      ...prev.captionStyle,
                      tplId: tpl.tplId,
                      font: tpl.font,
                      size: tpl.size,
                      y: tpl.y,
                      x: 0.5,
                      anim: tpl.anim,
                      c1: tpl.c1,
                      c2: tpl.c2,
                      c3: tpl.c3,
                      bgEnabled: tpl.bgEnabled,
                      bgColor: tpl.bgColor,
                      shadowBlur: tpl.shadowBlur,
                      outlineWidth: tpl.outlineWidth,
                      gradColors: tpl.gradColors,
                      glitch: Boolean(tpl.glitch),
                    },
                  }));
                  setCaptions((prev) =>
                    prev.map((c) => {
                      const next = { ...c };
                      delete next.style;
                      delete next.karaoke;
                      return next;
                    })
                  );
                  say(`Applied "${tpl.name}" template to all captions.`);
                }}
                onGenerateFromVoice={handleGenerateCaptionsFromVoice}
                onCancelGenerateFromVoice={handleCancelGenerateCaptions}
                onAddCaptionAtPlayhead={() => {
                  pushUndo();
                  const id = uid('cap');
                  const a = Number(currentTime.toFixed(1));
                  const b = Number((currentTime + 2).toFixed(1));
                  const text = 'New subtitle';
                  setCaptions((prev) =>
                    [
                      ...prev,
                      {
                        id,
                        text,
                        a,
                        b,
                        words: buildWordsForEditedText(text, a, b),
                      },
                    ].sort((x, y) => x.a - y.a)
                  );
                  setSelection({ type: 'caption', id });
                }}
                onUpdateCaption={(id, patch) =>
                  setCaptions((prev) =>
                    prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
                  )
                }
                onApplyCaptionLayoutToAll={handleApplyCaptionLayoutToAll}
                onSplitCaption={handleSplitCaption}
                onMergeCaptionWithNext={handleMergeCaptionWithNext}
                onDeleteCaption={(id) => {
                  pushUndo();
                  setCaptions((prev) => prev.filter((c) => c.id !== id));
                }}
                onClearCaptions={() => {
                  pushUndo();
                  setCaptions([]);
                }}
                onImportSRT={async (file) => {
                  const parsed = parseSRT(await file.text());
                  if (parsed.length) {
                    pushUndo();
                    setCaptions(parsed);
                    say(`Imported ${parsed.length} subtitles from ${file.name}.`);
                  } else {
                    say('No valid SRT entries found in file.', true);
                  }
                }}
                onExportSRT={() => {
                  const srt = captionsToSRT(captions);
                  const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${settings.projectName || 'subtitles'}.srt`;
                  a.click();
                  URL.revokeObjectURL(url);
                  say('Exported SRT subtitles file.');
                }}
                asrBusy={asrBusy}
                asrProgress={asrProgress}
                asrPercent={asrPercent}
                asrError={asrError}
                asrWarning={asrWarning}
              />
            );
          })()}

          {activeTab === 'tpl' && (
            <TemplatesPanel
              activeTemplateId={settings.templateId}
              onApplyTemplate={handleApplyTemplate}
            />
          )}

          {activeTab === 'edit' && (
            <ClipEditorPanel
              clips={visualClips}
              selectedClipId={selectedVisualId}
              onSelectClip={(id) => setSelection({ type: 'visual', id })}
              onUpdateClip={(id, patch) => {
                setVisualClips((prev) =>
                  prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
                );
              }}
              onReorderClip={(id, dir) => {
                const idx = visualClips.findIndex((c) => c.id === id);
                const target = idx + dir;
                if (idx < 0 || target < 0 || target >= visualClips.length) return;
                pushUndo();
                setVisualClips((prev) => {
                  const copy = [...prev];
                  const [moved] = copy.splice(idx, 1);
                  copy.splice(target, 0, moved);
                  return copy;
                });
              }}
              onDeleteClip={(id) => {
                pushUndo();
                mediaRegistry.releaseClipVideo(id);
                setVisualClips((prev) => prev.filter((c) => c.id !== id));
                if (selectedVisualId === id) setSelection(null);
              }}
              onFreezeFrame={handleToggleFreezeClip}
              onInsertAfterSelected={() => {
                const idx = selectedVisualId
                  ? visualClips.findIndex((c) => c.id === selectedVisualId)
                  : visualClips.length - 1;
                pendingInsertIndexRef.current = idx + 1;
                quickFileInputRef.current?.click();
              }}
            />
          )}

          {activeTab === 'proj' && (
            <ProjectsPanel
              currentProjectId={projectId}
              currentProjectName={settings.projectName}
              onSaveNow={handleSaveProject}
              onLoadProject={handleLoadProject}
              onNewProject={handleNewProject}
              onExportJSON={() => {
                const rec = buildProjectRecord();
                const blob = new Blob([JSON.stringify(rec, null, 2)], {
                  type: 'application/json',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${rec.name.replace(/[^a-z0-9_-]+/gi, '_')}.reelstudio.json`;
                a.click();
                URL.revokeObjectURL(url);
                say('Exported project JSON.');
              }}
              onImportJSON={async (file) => {
                try {
                  const parsed = JSON.parse(
                    await file.text()
                  ) as SavedProjectRecord;
                  if (!parsed?.snapshot) throw new Error('Invalid project file.');
                  await handleLoadProject(parsed);
                } catch (err) {
                  say(
                    err instanceof Error ? err.message : 'Invalid JSON project.',
                    true
                  );
                }
              }}
            />
          )}

          {activeTab === 'exp' && (
            <ExportPanel
              settings={settings}
              totalDuration={totalDuration}
              captionCount={captions.length}
              exporting={exporting}
              exportProgressPct={exportProgressPct}
              exportedVideos={exportedVideos}
              onUpdateSettings={(patch) => {
                setSettings((prev) => {
                  const next = { ...prev, ...patch };
                  if (user && (patch.aspectRatio || patch.quality)) {
                    void syncPreferencesToCloud(next.aspectRatio, next.quality);
                  }
                  return next;
                });
              }}
              onStartExport={() => void runPlaybackOrExport(true)}
              onCancelExport={handleCancelExport}
              onRemoveExported={(id) => {
                setExportedVideos((prev) => {
                  const target = prev.find((v) => v.id === id);
                  if (target) URL.revokeObjectURL(target.url);
                  return prev.filter((v) => v.id !== id);
                });
              }}
            />
          )}
          </div>
        </aside>

        {/* Center: Main Preview Player */}
        <div className="flex-1 min-w-0 min-h-[160px] h-full flex flex-col overflow-hidden">
          <PreviewStage
            canvasRef={canvasRef}
            hasMedia={visualClips.length > 0}
            playing={playing}
            currentTime={currentTime}
            totalDuration={totalDuration}
            aspectRatio={settings.aspectRatio}
            quality={settings.quality}
            fps={settings.fps}
            canvasWidth={previewW}
            canvasHeight={previewH}
            previewMuted={previewMuted}
            overlayBoxes={previewOverlayBoxes}
            selectedOverlay={selection}
            onSelectOverlay={(sel) => setSelection(sel)}
            onUpdateOverlayTransform={handleUpdateOverlayTransform}
            onApplyCaptionLayoutToAll={handleApplyCaptionLayoutToAll}
            onSnapshotUndo={pushUndo}
            onTogglePlay={() => void runPlaybackOrExport(false)}
            onSeek={handleSeekFromTimeline}
            onStepFrame={(delta) => {
              if (playing) return;
              const dt = delta / settings.fps;
              setCurrentTime((t) => clamp(t + dt, 0, Math.max(0, totalDuration)));
            }}
            onQuickImport={() => quickFileInputRef.current?.click()}
            onChangeQuality={(q) =>
              setSettings((prev) => ({ ...prev, quality: q }))
            }
            onCycleAspectRatio={() => {
              const order: AspectRatioOption[] = ['16:9', '9:16', '1:1', '4:5'];
              const next =
                order[(order.indexOf(settings.aspectRatio) + 1) % order.length];
              setSettings((prev) => ({ ...prev, aspectRatio: next }));
            }}
            onTogglePreviewMute={() => setPreviewMuted((v) => !v)}
            onSplitAtPlayhead={handleSplitAtPlayhead}
          />
        </div>

        {/* Right: Inspector Panel (desktop column + mobile drawer sheet) */}
        <div
          className={`
            md:w-[268px] lg:w-[290px] shrink-0 md:static md:block md:h-full md:min-h-0 overflow-hidden
            ${
              mobileInspectorOpen
                ? 'fixed left-0 right-0 bottom-[62px] max-h-[58vh] z-35 rounded-t-2xl border-t border-[#262a34] shadow-[0_-12px_30px_rgba(0,0,0,0.75)] block overflow-y-auto bg-[#14161b]'
                : 'hidden md:block'
            }
          `}
        >
          <InspectorPanel
            selectedClip={selectedVisualClip}
            selectedClipRange={selectedClipRange}
            currentTime={currentTime}
            selectedText={selectedTextObj}
            selectedCaption={selectedCaptionObj}
            captionStyle={settings.captionStyle}
            selectedAudio={selectedAudioObj}
            onUpdateVisualClip={(id, patch) => {
              setVisualClips((prev) =>
                prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
              );
            }}
            onFreezeFrame={handleToggleFreezeClip}
            onUpdateText={(id, patch) =>
              setTextOverlays((prev) =>
                prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
              )
            }
            onUpdateCaption={(id, patch) =>
              setCaptions((prev) =>
                prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
              )
            }
            onApplyCaptionLayoutToAll={handleApplyCaptionLayoutToAll}
            onUpdateAudio={(id, patch) =>
              setAudioClips((prev) =>
                prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
              )
            }
            onOpenTab={(t) => handleSelectTab(t)}
            onSnapshotUndo={pushUndo}
          />
        </div>
        </div>

        {/* Draggable Divider to Resize Timeline Height */}
        <div
          role="separator"
          aria-orientation="horizontal"
          title="Drag vertically to resize timeline height"
          onPointerDown={startTimelineResize}
          className="hidden md:flex items-center justify-center h-2 w-full cursor-row-resize shrink-0 select-none group"
        >
          <div className="w-16 h-1 rounded-full bg-[#2e3340] group-hover:bg-[#ff9340] transition-colors" />
        </div>

        {/* Bottom Full-Width Multi-Track Timeline spanning 100% under all panels */}
        <div
          className="w-full shrink-0 px-1.5 pb-1.5 h-[225px] md:h-[var(--tl-h)] min-h-[190px]"
          style={{ '--tl-h': `${timelineHeight}px` } as React.CSSProperties}
        >
          <Timeline
            v1Timeline={v1Timeline}
            v2Overlays={v2Overlays}
            textOverlays={textOverlays}
            captions={captions}
            audioClips={audioClips}
            audioTracks={settings.audioTracks}
            beatMarkers={settings.beatMarkers || []}
            totalDuration={totalDuration}
            currentTime={currentTime}
            fps={settings.fps}
            zoomPps={zoomPps}
            snapEnabled={snapEnabled}
            toolMode={toolMode}
            selection={selection}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onChangeToolMode={setToolMode}
            onChangeZoom={(pps) => {
              setZoomPps(pps);
              saveLocalPrefs({ timelineZoom: pps });
            }}
            onToggleSnap={() => {
              setSnapEnabled((prev) => {
                const next = !prev;
                saveLocalPrefs({ snapEnabled: next });
                return next;
              });
            }}
            onFitView={(vw) => {
              const fitted = clamp(
                Number(((vw - 60) / Math.max(5, totalDuration)).toFixed(2)),
                0.25,
                240
              );
              setZoomPps(fitted);
              saveLocalPrefs({ timelineZoom: fitted });
            }}
            onSeek={handleSeekFromTimeline}
            onSelect={(sel, openPanel) => {
              setSelection(sel);
              if (openPanel && sel) {
                if (sel.type === 'caption') setActiveTab('cap');
                else if (sel.type === 'text') {
                  const tObj = textOverlays.find((t) => t.id === sel.id);
                  setActiveTab(tObj?.kind === 'sticker' ? 'stk' : 'txt');
                } else if (sel.type === 'audio') setActiveTab('aud');
                setMobilePanelOpen(true);
              }
            }}
            onOpenTransitionForClip={(clipId) => {
              setSelection({ type: 'visual', id: clipId });
              setActiveTab('tr');
              setMobilePanelOpen(true);
            }}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onSplit={handleSplitAtPlayhead}
            onSplitAtTime={splitClipAtTime}
            onDuplicate={handleDuplicateSelected}
            onDelete={handleDeleteSelected}
            onShuffle={() => {
              setSeed(Math.floor(Math.random() * 97));
              say('Shuffled camera movements and transitions.');
            }}
            onAddMedia={() => quickFileInputRef.current?.click()}
            onAddTextAtPlayhead={() => {
              pushUndo();
              const id = uid('txt');
              setTextOverlays((prev) => [
                ...prev,
                {
                  id,
                  kind: 'text',
                  text: 'NEW TITLE',
                  start: Number(currentTime.toFixed(1)),
                  end: Number((currentTime + 3).toFixed(1)),
                  style: { ...settings.titleStyle },
                },
              ]);
              setSelection({ type: 'text', id });
              setActiveTab('txt');
              setMobilePanelOpen(true);
            }}
            onReorderV1={(fromIdx, toIdx) => {
              const v1 = visualClips.filter((c) => c.track === 0);
              const fromClip = v1[fromIdx];
              const toClip = v1[toIdx];
              if (!fromClip || !toClip) return;
              pushUndo();
              setVisualClips((prev) => {
                const fAll = prev.findIndex((c) => c.id === fromClip.id);
                const tAll = prev.findIndex((c) => c.id === toClip.id);
                if (fAll < 0 || tAll < 0) return prev;
                const copy = [...prev];
                const [moved] = copy.splice(fAll, 1);
                copy.splice(tAll, 0, moved);
                return copy;
              });
            }}
            onMoveClipTrack={(clipId, targetTrack, startTime) => {
              pushUndo();
              setVisualClips((prev) =>
                prev.map((c) =>
                  c.id === clipId
                    ? {
                        ...c,
                        track: targetTrack,
                        startTime: startTime ?? currentTime,
                        scale: targetTrack === 1 && c.scale === 1 ? 0.38 : c.scale,
                      }
                    : c
                )
              );
            }}
            onResizeVisualClip={(clipId, newDur, newStart) => {
              setVisualClips((prev) =>
                prev.map((c) =>
                  c.id === clipId
                    ? {
                        ...c,
                        dur: Math.max(0.25, newDur),
                        startTime: newStart !== undefined ? newStart : c.startTime,
                      }
                    : c
                )
              );
            }}
            onUpdateCaptionTiming={(capId, a, b) => {
              const safeA = Math.max(0, a);
              const safeB = Math.max(safeA + 0.2, b);
              setCaptions((prev) =>
                prev.map((c) => {
                  if (c.id !== capId) return c;
                  const oldSpan = Math.max(0.1, c.b - c.a);
                  const newSpan = Math.max(0.2, safeB - safeA);
                  const words = c.words?.map((w) => ({
                    ...w,
                    a: Number((safeA + ((w.a - c.a) / oldSpan) * newSpan).toFixed(2)),
                    b: Number((safeA + ((w.b - c.a) / oldSpan) * newSpan).toFixed(2)),
                  }));
                  return { ...c, a: safeA, b: safeB, words };
                })
              );
            }}
            onUpdateTextTiming={(txtId, start, end) => {
              setTextOverlays((prev) =>
                prev.map((t) =>
                  t.id === txtId
                    ? { ...t, start: Math.max(0, start), end: Math.max(start + 0.2, end) }
                    : t
                )
              );
            }}
            onUpdateAudioTiming={(audId, startOffset, dur) => {
              setAudioClips((prev) =>
                prev.map((a) =>
                  a.id === audId
                    ? { ...a, startOffset: Math.max(0, startOffset), dur: Math.max(0.25, dur) }
                    : a
                )
              );
            }}
            onToggleAudioTrackMute={(idx) => {
              setSettings((prev) => {
                const next = [...prev.audioTracks] as ProjectSettings['audioTracks'];
                next[idx] = { ...next[idx], muted: !next[idx].muted };
                return { ...prev, audioTracks: next };
              });
            }}
            onToggleAudioTrackSolo={(idx) => {
              setSettings((prev) => {
                const next = [...prev.audioTracks] as ProjectSettings['audioTracks'];
                next[idx] = { ...next[idx], solo: !next[idx].solo };
                return { ...prev, audioTracks: next };
              });
            }}
            onSnapshotBeforeDrag={pushUndo}
          />
        </div>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <StudioWorkspace />
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
