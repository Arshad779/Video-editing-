import React, { useState } from 'react';
import {
  ArrowDownAZ,
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Clipboard,
  FileAudio,
  FileImage,
  Film,
  Music2,
  Plus,
  Search,
  Sparkles,
  Upload,
  Waves,
} from 'lucide-react';
import { AUTO_EDIT_STYLES } from '../../data/presets';
import type {
  AudioClip,
  AutoEditStyleId,
  CaptionItem,
  ProjectSettings,
  TabId,
  VisualClip,
} from '../../types/editor';
import { mediaRegistry } from '../../utils/mediaRegistry';
import { formatTime } from '../../utils/timelineMath';

interface MediaPanelProps {
  visualClips: VisualClip[];
  audioClips: AudioClip[];
  captions: CaptionItem[];
  selectedClipId: string | null;
  totalDuration: number;
  settings: ProjectSettings;
  onImportFiles: (files: File[], kindHint?: 'voice' | 'music') => void;
  onPasteFromClipboard: () => void;
  onSelectClip: (id: string) => void;
  onSortClipsByName: () => void;
  onUpdateSettings: (patch: Partial<ProjectSettings>) => void;
  onRunAutoEdit: (styleId: AutoEditStyleId) => void;
  onOpenTab?: (tab: TabId) => void;
}

export const MediaPanel: React.FC<MediaPanelProps> = ({
  visualClips,
  audioClips,
  captions,
  selectedClipId,
  totalDuration,
  settings,
  onImportFiles,
  onPasteFromClipboard,
  onSelectClip,
  onSortClipsByName,
  onUpdateSettings,
  onRunAutoEdit,
  onOpenTab,
}) => {
  const [dragOver, setDragOver] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAutoEdit, setShowAutoEdit] = useState(false);

  const photoCount = visualClips.filter((c) => c.kind === 'image').length;
  const videoCount = visualClips.filter((c) => c.kind === 'video').length;
  const voiceCount = audioClips.filter((a) => a.track === 0).length;
  const musicCount = audioClips.filter((a) => a.track === 1).length;

  const filteredClips = visualClips.filter((c) =>
    c.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const sampleThumbUrl = (() => {
    const img = visualClips.find((c) => c.kind === 'image');
    return img ? mediaRegistry.getAsset(img.assetId)?.url : undefined;
  })();

  return (
    <div className="space-y-2.5">
      {/* Top Import + Search row matching CapCut Sidebar Panel */}
      <div className="flex items-center gap-1.5">
        <label className="px-2.5 py-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#303644] text-xs font-semibold text-[#f1f3f8] inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap">
          <Plus className="w-3.5 h-3.5 text-[#ff9340]" />
          <span>Import</span>
          <input
            type="file"
            multiple
            accept="image/*,video/*,audio/*,.mp3,.wav,.m4a,.aac,.ogg,.txt,.srt"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                onImportFiles(Array.from(e.target.files));
                e.target.value = '';
              }
            }}
          />
        </label>

        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-[#8b93a5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search and files"
            className="w-full bg-[#0d0f13] border border-[#262a34] focus:border-[#ff4d2e] outline-none rounded-lg pl-8 pr-2 py-1.5 text-xs text-[#f1f3f8] placeholder-[#8b93a5]"
          />
        </div>
      </div>

      {/* Media Bin Grid */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer?.files?.length) {
            onImportFiles(Array.from(e.dataTransfer.files));
          }
        }}
        className={`rounded-lg p-1.5 transition-colors border ${
          dragOver
            ? 'bg-[#24171a] border-[#ff4d2e]'
            : 'bg-[#0d0f13]/75 border-[#262a34]/70'
        }`}
      >
        <div className="grid grid-cols-3 gap-1.5">
          {/* + Import Tile */}
          <label className="aspect-[16/11] rounded-md border border-dashed border-[#303644] hover:border-[#ff4d2e] bg-[#191c22] hover:bg-[#21252e] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors">
            <input
              type="file"
              multiple
              accept="image/*,video/*,audio/*,.mp3,.wav,.m4a,.aac,.ogg,.txt,.srt"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  onImportFiles(Array.from(e.target.files));
                  e.target.value = '';
                }
              }}
            />
            <Plus className="w-4 h-4 text-[#f1f3f8]" />
            <span className="text-[10px] font-semibold text-[#8b93a5]">Import</span>
          </label>

          {filteredClips.map((c) => {
            const asset = mediaRegistry.getAsset(c.assetId);
            const isSel = selectedClipId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectClip(c.id)}
                className={`group text-left rounded-md overflow-hidden border transition-colors cursor-pointer ${
                  isSel
                    ? 'border-[#ff9340] ring-1 ring-[#ff9340]'
                    : 'border-[#262a34] hover:border-[#3e4656]'
                }`}
              >
                <div className="aspect-[16/11] bg-[#1c1f26] relative overflow-hidden">
                  {c.kind === 'image' && asset?.url ? (
                    <img
                      src={asset.url}
                      alt={c.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full grid place-items-center bg-[#182436] text-[#2dd4bf]">
                      <Film className="w-4 h-4" />
                    </div>
                  )}
                  <span className="absolute right-1 bottom-1 px-1 rounded bg-black/75 text-[9px] font-mono-num text-white">
                    {c.dur.toFixed(1)}s
                  </span>
                </div>
                <div className="px-1.5 py-0.5 bg-[#191c22] text-[10px] text-[#f1f3f8] truncate">
                  {c.name}
                </div>
              </button>
            );
          })}
        </div>

        {visualClips.length === 0 && (
          <p className="text-[10px] text-[#8b93a5] text-center pt-1.5 pb-0.5">
            Drop car photos, videos, voice, or music · Ctrl+V pastes image
          </p>
        )}
      </div>

      {/* CapCut-style Audio Section (Music | Sound Effects) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#f1f3f8]">Audio</span>
          <span className="text-[10px] text-[#8b93a5] font-mono-num">
            {voiceCount} vox · {musicCount} bgm
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onOpenTab?.('aud')}
            className="rounded-lg bg-[#1c1f26] hover:bg-[#232730] border border-[#262a34] py-2 px-2 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
          >
            <Music2 className="w-4 h-4 text-[#f1f3f8]" />
            <span className="text-[11px] font-medium text-[#d5dae6]">Music</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenTab?.('aud')}
            className="rounded-lg bg-[#1c1f26] hover:bg-[#232730] border border-[#262a34] py-2 px-2 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
          >
            <Waves className="w-4 h-4 text-[#2dd4bf]" />
            <span className="text-[11px] font-medium text-[#d5dae6]">Sound Effects</span>
          </button>
        </div>
      </div>

      {/* Effects Section (Glitch | Motion Blur) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#f1f3f8]">Effects</span>
          <button
            type="button"
            onClick={() => onOpenTab?.('fx')}
            className="text-[10px] text-[#8b93a5] hover:text-[#f1f3f8] cursor-pointer"
          >
            All →
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onOpenTab?.('fx')}
            className="group rounded-lg overflow-hidden border border-[#262a34] hover:border-[#3e4656] bg-[#191c22] text-left cursor-pointer transition-colors"
          >
            <div className="h-11 relative overflow-hidden bg-[#13151c]">
              {sampleThumbUrl ? (
                <img
                  src={sampleThumbUrl}
                  alt="Glitch preview"
                  className="w-full h-full object-cover contrast-125 saturate-150 translate-x-[1px]"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#1f1024] via-[#4a1936] to-[#0f3842]" />
              )}
              <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,transparent,transparent_3px,rgba(255,46,99,0.2)_3px,rgba(8,217,214,0.2)_4px)]" />
            </div>
            <div className="px-2 py-1 text-[10.5px] font-medium text-[#d5dae6] text-center truncate">
              Glitch
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenTab?.('fx')}
            className="group rounded-lg overflow-hidden border border-[#262a34] hover:border-[#3e4656] bg-[#191c22] text-left cursor-pointer transition-colors"
          >
            <div className="h-11 relative overflow-hidden bg-[#13151c]">
              {sampleThumbUrl ? (
                <img
                  src={sampleThumbUrl}
                  alt="Motion Blur preview"
                  className="w-full h-full object-cover blur-[1.4px] scale-110"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-r from-[#0e1522] via-[#1c3d5a] to-[#0e1522]" />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -skew-x-12" />
            </div>
            <div className="px-2 py-1 text-[10.5px] font-medium text-[#d5dae6] text-center truncate">
              Motion Blur
            </div>
          </button>
        </div>
      </div>

      {/* Transitions Section (Fade | Dissolve) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#f1f3f8]">Transitions</span>
          <button
            type="button"
            onClick={() => onOpenTab?.('tr')}
            className="text-[10px] text-[#8b93a5] hover:text-[#f1f3f8] cursor-pointer"
          >
            All →
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onOpenTab?.('tr')}
            className="group rounded-lg overflow-hidden border border-[#262a34] hover:border-[#3e4656] bg-[#191c22] text-left cursor-pointer transition-colors"
          >
            <div className="h-11 bg-gradient-to-r from-[#b8bec9] via-[#4b5563] to-[#111318]" />
            <div className="px-2 py-1 text-[10.5px] font-medium text-[#d5dae6] text-center truncate">
              Fade
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenTab?.('tr')}
            className="group rounded-lg overflow-hidden border border-[#262a34] hover:border-[#3e4656] bg-[#191c22] text-left cursor-pointer transition-colors"
          >
            <div className="h-11 bg-[linear-gradient(45deg,#3b4150_25%,#1b1e25_25%,#1b1e25_50%,#3b4150_50%,#3b4150_75%,#1b1e25_75%)] bg-[length:14px_14px] flex items-center justify-center">
              <ArrowLeftRight className="w-3.5 h-3.5 text-white/75" />
            </div>
            <div className="px-2 py-1 text-[10.5px] font-medium text-[#d5dae6] text-center truncate">
              Dissolve
            </div>
          </button>
        </div>
      </div>

      {/* Filters Section (Cinematic | Retro) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#f1f3f8]">Filters</span>
          <button
            type="button"
            onClick={() => onOpenTab?.('flt')}
            className="text-[10px] text-[#8b93a5] hover:text-[#f1f3f8] cursor-pointer"
          >
            All →
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onOpenTab?.('flt')}
            className="group rounded-lg overflow-hidden border border-[#262a34] hover:border-[#3e4656] bg-[#191c22] text-left cursor-pointer transition-colors"
          >
            <div className="h-11 relative overflow-hidden bg-[#101824]">
              {sampleThumbUrl ? (
                <img
                  src={sampleThumbUrl}
                  alt="Cinematic filter preview"
                  className="w-full h-full object-cover contrast-125 saturate-110 hue-rotate-[-8deg]"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-tr from-[#0f172a] via-[#c26119]/60 to-[#0ea5e9]/45" />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
            </div>
            <div className="px-2 py-1 text-[10.5px] font-medium text-[#d5dae6] text-center truncate">
              Cinematic
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenTab?.('flt')}
            className="group rounded-lg overflow-hidden border border-[#262a34] hover:border-[#3e4656] bg-[#191c22] text-left cursor-pointer transition-colors"
          >
            <div className="h-11 relative overflow-hidden bg-[#29170b]">
              {sampleThumbUrl ? (
                <img
                  src={sampleThumbUrl}
                  alt="Retro filter preview"
                  className="w-full h-full object-cover sepia-[0.55] contrast-110 brightness-95"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#3b1c0a] via-[#8a4f1e] to-[#d4a359]/45" />
              )}
              <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_16px_rgba(0,0,0,0.65)]" />
            </div>
            <div className="px-2 py-1 text-[10.5px] font-medium text-[#d5dae6] text-center truncate">
              Retro
            </div>
          </button>
        </div>
      </div>

      {/* Quick Track Import Actions */}
      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
        <label className="px-2 py-1.5 rounded-lg bg-[#1c1f26] hover:bg-[#232730] border border-[#262a34] text-[10.5px] font-semibold text-[#f1f3f8] inline-flex items-center justify-center gap-1 cursor-pointer">
          <FileImage className="w-3 h-3 text-[#ff9340]" />
          <span>+ Visuals</span>
          <input
            type="file"
            multiple
            accept="image/*,video/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                onImportFiles(Array.from(e.target.files));
                e.target.value = '';
              }
            }}
          />
        </label>

        <button
          type="button"
          onClick={onPasteFromClipboard}
          className="px-2 py-1.5 rounded-lg bg-[#1c1f26] hover:bg-[#232730] border border-[#262a34] text-[10.5px] font-semibold text-[#f1f3f8] inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Clipboard className="w-3 h-3 text-[#ff9340]" />
          <span>Paste photo</span>
        </button>

        <label className="px-2 py-1.5 rounded-lg bg-[#1c1f26] hover:bg-[#232730] border border-[#262a34] text-[10.5px] font-semibold text-[#f1f3f8] inline-flex items-center justify-center gap-1 cursor-pointer">
          <FileAudio className="w-3 h-3 text-[#2dd4bf]" />
          <span>+ Voice-over</span>
          <input
            type="file"
            accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                onImportFiles(Array.from(e.target.files), 'voice');
                e.target.value = '';
              }
            }}
          />
        </label>

        <label className="px-2 py-1.5 rounded-lg bg-[#1c1f26] hover:bg-[#232730] border border-[#262a34] text-[10.5px] font-semibold text-[#f1f3f8] inline-flex items-center justify-center gap-1 cursor-pointer">
          <Upload className="w-3 h-3 text-[#ffd06b]" />
          <span>+ Music</span>
          <input
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                onImportFiles(Array.from(e.target.files), 'music');
                e.target.value = '';
              }
            }}
          />
        </label>
      </div>

      {/* Metadata bar */}
      <div className="flex flex-wrap items-center justify-between gap-x-1.5 text-[10px] text-[#8b93a5] font-mono-num py-1 border-y border-[#262a34]">
        <span>
          {photoCount} img · {videoCount} vid · {captions.length} subs
        </span>
        <span className="text-[#f1f3f8] font-semibold">{formatTime(totalDuration)}</span>
      </div>

      {visualClips.length > 1 && (
        <button
          type="button"
          onClick={onSortClipsByName}
          className="w-full px-2 py-1.5 rounded-lg bg-[#0d0f13] hover:bg-[#1c1f26] border border-[#262a34] text-[10.5px] text-[#8b93a5] hover:text-[#f1f3f8] inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <ArrowDownAZ className="w-3.5 h-3.5" />
          <span>Sort clips by filename</span>
        </button>
      )}

      {/* Collapsible Smart Auto Editor */}
      <div className="rounded-lg bg-[#191c22] border border-[#262a34] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAutoEdit((v) => !v)}
          className="w-full px-2.5 py-2 flex items-center justify-between text-[11px] font-bold text-[#f1f3f8] hover:bg-[#21252e] cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#ff9340]" />
            <span>Smart Auto Editor</span>
          </span>
          {showAutoEdit ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#8b93a5]" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[#8b93a5]" />
          )}
        </button>

        {showAutoEdit && (
          <div className="p-2 pt-0 space-y-2 border-t border-[#262a34]">
            <div className="grid grid-cols-2 gap-1.5 pt-2">
              {AUTO_EDIT_STYLES.map((st) => {
                const active = settings.autoEditStyle === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onUpdateSettings({ autoEditStyle: st.id })}
                    className={`text-left px-2 py-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#ff4d2e]/15 border-[#ff4d2e] text-[#f1f3f8]'
                        : 'bg-[#14161b] border-[#262a34] text-[#8b93a5] hover:text-[#f1f3f8]'
                    }`}
                  >
                    <div className="text-[10.5px] font-semibold truncate">{st.label}</div>
                    <div className="text-[9px] opacity-75 truncate">{st.summary}</div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onRunAutoEdit(settings.autoEditStyle)}
              className="w-full py-2 rounded-lg bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] hover:brightness-110 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Auto-Build ({AUTO_EDIT_STYLES.find((s) => s.id === settings.autoEditStyle)?.label})
              </span>
            </button>

            <div className="space-y-1 text-[10.5px] text-[#d5dae6]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.fitToVoice}
                  onChange={(e) => onUpdateSettings({ fitToVoice: e.target.checked })}
                  className="accent-[#ff4d2e]"
                />
                <span>Match length to narration</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoStartOnDrop}
                  onChange={(e) =>
                    onUpdateSettings({ autoStartOnDrop: e.target.checked })
                  }
                  className="accent-[#ff4d2e]"
                />
                <span>Auto edit on file drop</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoExportAfterEdit}
                  onChange={(e) =>
                    onUpdateSettings({ autoExportAfterEdit: e.target.checked })
                  }
                  className="accent-[#ff4d2e]"
                />
                <span>Auto-export after edit</span>
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
