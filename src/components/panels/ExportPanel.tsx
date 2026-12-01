import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Square,
  Trash2,
} from 'lucide-react';
import { EXPORT_PRESETS } from '../../data/presets';
import type {
  AspectRatioOption,
  ExportedVideoItem,
  ProjectSettings,
  QualityOption,
} from '../../types/editor';
import {
  check4KCapability,
  computeCanvasDims,
  detectExportFormat,
  formatTime,
} from '../../utils/timelineMath';

interface ExportPanelProps {
  settings: ProjectSettings;
  totalDuration: number;
  captionCount?: number;
  exporting: boolean;
  exportProgressPct: number;
  exportedVideos: ExportedVideoItem[];
  onUpdateSettings: (patch: Partial<ProjectSettings>) => void;
  onStartExport: () => void;
  onCancelExport: () => void;
  onRemoveExported: (id: string) => void;
}

export const ExportPanel: React.FC<ExportPanelProps> = ({
  settings,
  totalDuration,
  captionCount = 0,
  exporting,
  exportProgressPct,
  exportedVideos,
  onUpdateSettings,
  onStartExport,
  onCancelExport,
  onRemoveExported,
}) => {
  const formatInfo = detectExportFormat();
  const cap4k = check4KCapability();
  const [outW, outH] = computeCanvasDims(settings);

  // Estimate bitrate & file size
  const estBps =
    settings.bitrateMbps && settings.bitrateMbps > 0
      ? settings.bitrateMbps * 1_000_000
      : Math.max(
          4_000_000,
          Math.min(45_000_000, outW * outH * settings.fps * 0.1)
        );
  const estMB = ((estBps / 8) * Math.max(1, totalDuration)) / (1024 * 1024);

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-base font-bold text-[#f1f3f8]">Export Video</h4>
        <p className="text-xs text-[#8b93a5] mt-0.5">
          Choose platform preset, resolution, FPS &amp; bitrate. Captions are burned directly into video frames.
        </p>
      </div>

      {/* 1-Click Platform Export Presets */}
      <div className="space-y-1.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b93a5]">
          Platform Presets
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {EXPORT_PRESETS.map((p) => {
            const disabled = p.quality === '2160' && !cap4k.supported;
            const active =
              settings.aspectRatio === p.aspectRatio &&
              settings.quality === p.quality &&
              settings.fps === p.fps;
            return (
              <button
                key={p.id}
                type="button"
                disabled={disabled}
                onClick={() =>
                  onUpdateSettings({
                    aspectRatio: p.aspectRatio,
                    quality: p.quality,
                    fps: p.fps,
                    bitrateMbps: p.bitrateMbps,
                  })
                }
                className={`px-2 py-1.5 rounded-lg border text-left text-[11px] font-semibold cursor-pointer disabled:opacity-40 ${
                  active
                    ? 'bg-[#ff4d2e]/15 border-[#ff4d2e] text-[#ff9340]'
                    : 'bg-[#191c22] border-[#262a34] text-[#f1f3f8] hover:border-[#3d4454]'
                }`}
              >
                <div className="truncate">{p.label}</div>
                <div className="text-[9.5px] text-[#8b93a5] font-mono-num">
                  {p.aspectRatio} · {p.fps}fps · {p.bitrateMbps}Mbps
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
          Aspect Ratio
          <select
            value={settings.aspectRatio}
            onChange={(e) =>
              onUpdateSettings({
                aspectRatio: e.target.value as AspectRatioOption,
              })
            }
            className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
          >
            <option value="16:9">16:9 YouTube</option>
            <option value="9:16">9:16 YouTube Shorts / Reels</option>
            <option value="1:1">1:1 Square</option>
            <option value="4:5">4:5 Portrait Feed</option>
            <option value="custom">Custom Dimensions</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
          Resolution
          <select
            value={settings.quality}
            onChange={(e) =>
              onUpdateSettings({ quality: e.target.value as QualityOption })
            }
            className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
          >
            <option value="480">480p Fast</option>
            <option value="720">720p HD</option>
            <option value="1080">1080p Full HD</option>
            <option value="2160" disabled={!cap4k.supported}>
              4K UHD {cap4k.supported ? '' : '(Hardware limit)'}
            </option>
          </select>
        </label>

        {settings.aspectRatio === 'custom' && (
          <>
            <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
              Custom Width (px)
              <input
                type="number"
                min={320}
                max={3840}
                step={2}
                value={settings.customWidth}
                onChange={(e) =>
                  onUpdateSettings({
                    customWidth: Math.max(320, Number(e.target.value) || 1280),
                  })
                }
                className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8] font-mono-num"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
              Custom Height (px)
              <input
                type="number"
                min={320}
                max={3840}
                step={2}
                value={settings.customHeight}
                onChange={(e) =>
                  onUpdateSettings({
                    customHeight: Math.max(320, Number(e.target.value) || 720),
                  })
                }
                className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8] font-mono-num"
              />
            </label>
          </>
        )}

        <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
          Frame Rate
          <select
            value={settings.fps}
            onChange={(e) =>
              onUpdateSettings({ fps: Number(e.target.value) as 30 | 60 })
            }
            className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
          >
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
          Quality / Bitrate
          <select
            value={settings.bitrateMbps ?? 0}
            onChange={(e) =>
              onUpdateSettings({ bitrateMbps: Number(e.target.value) })
            }
            className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
          >
            <option value={0}>Auto (Recommended)</option>
            <option value={6}>6 Mbps (Small File)</option>
            <option value={12}>12 Mbps (YouTube 1080p)</option>
            <option value={20}>20 Mbps (High Bitrate)</option>
            <option value={35}>35 Mbps (YouTube 4K)</option>
            <option value={50}>50 Mbps (Master)</option>
          </select>
        </label>
      </div>

      {/* Real Codec & File Estimate Info */}
      <div className="p-3 rounded-xl bg-[#21252e]/60 border border-[#262a34] space-y-1.5 text-xs">
        <div className="flex items-center justify-between text-[#f1f3f8] font-mono-num">
          <span>Output Size: {outW}×{outH}</span>
          <span>Est. ~{estMB.toFixed(1)} MB</span>
        </div>
        {captionCount > 0 && (
          <div className="text-[11px] text-[#6ce69c] font-semibold">
            ✓ {captionCount} synced captions will be burned into the exported video.
          </div>
        )}
        <div className="flex items-start gap-1.5 text-[11px] text-[#8b93a5]">
          {formatInfo.isMp4Supported ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-[#6ce69c] shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 text-[#ffd06b] shrink-0 mt-0.5" />
          )}
          <span>
            Detected container: <strong className="text-[#f1f3f8]">{formatInfo.container}</strong> ({formatInfo.codecLabel}).{' '}
            {!formatInfo.isMp4Supported &&
              'This browser does not expose hardware MP4 MediaRecorder encoding, so ReelStudio exports genuine WebM (supported by YouTube & VLC).'}
          </span>
        </div>
        {!cap4k.supported && (
          <div className="text-[11px] text-[#ffd06b]">{cap4k.reason}</div>
        )}
      </div>

      {/* Export / Cancel Button */}
      {exporting ? (
        <div className="space-y-2">
          <div className="w-full h-2 rounded-full bg-[#262a34] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#ff4d2e] to-[#ff9340]"
              style={{ width: `${Math.min(100, exportProgressPct)}%` }}
            />
          </div>
          <button
            type="button"
            onClick={onCancelExport}
            className="w-full py-3 rounded-xl bg-[#2a1414] hover:bg-[#3d1b1b] border border-[#ff4d2e] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Square className="w-4 h-4" />
            <span>Cancel Export ({Math.round(exportProgressPct)}%)</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onStartExport}
          className="w-full py-3 rounded-xl bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] hover:brightness-110 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Export {formatInfo.container} Video</span>
        </button>
      )}

      {/* Exported Results */}
      {exportedVideos.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-[#262a34]">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#8b93a5]">
            Ready Downloads ({exportedVideos.length})
          </h5>
          {exportedVideos.map((vid) => (
            <div
              key={vid.id}
              className="p-3 rounded-xl bg-[#21252e] border border-[#262a34] space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#f1f3f8] truncate">
                  {vid.filename}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveExported(vid.id)}
                  className="text-[#8b93a5] hover:text-[#ff6b6b] cursor-pointer"
                  title="Release memory"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <video
                src={vid.url}
                controls
                playsInline
                className="w-full max-h-52 rounded-lg bg-black"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#8b93a5] font-mono-num">
                  {formatTime(vid.duration)} · {vid.width}×{vid.height} ·{' '}
                  {vid.ext.toUpperCase()} · {(vid.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                </span>
                <a
                  href={vid.url}
                  download={vid.filename}
                  className="px-3 py-1.5 rounded-lg bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] text-white text-xs font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
