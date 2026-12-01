import React, { useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { ProjectSettings, TextOverlayItem } from '../../types/editor';
import { TextStyleEditor } from './TextStyleEditor';

interface TextPanelProps {
  settings: ProjectSettings;
  textOverlays: TextOverlayItem[];
  selectedTextId: string | null;
  currentTime: number;
  onUpdateSettings: (patch: Partial<ProjectSettings>) => void;
  onAddTextOverlay: (presetText?: string, tplId?: string) => void;
  onSelectTextOverlay: (id: string) => void;
  onUpdateTextOverlay: (id: string, patch: Partial<TextOverlayItem>) => void;
  onDeleteTextOverlay: (id: string) => void;
}

const QUICK_TEXT_PRESETS = [
  { id: 'cine', label: 'EPISODE 1: TRACK DAY', tag: 'Title' },
  { id: 'spec', label: '700 HP · TWIN-TURBO V8', tag: 'Spec Pill' },
  { id: 'head', label: '0–100 KM/H IN 2.8S', tag: 'Headline' },
  { id: 'doc', label: 'NÜRBURGRING LAP RECORD', tag: 'Lower 3rd' },
];

export const TextPanel: React.FC<TextPanelProps> = ({
  settings,
  textOverlays,
  selectedTextId,
  currentTime,
  onUpdateSettings,
  onAddTextOverlay,
  onSelectTextOverlay,
  onUpdateTextOverlay,
  onDeleteTextOverlay,
}) => {
  const [query, setQuery] = useState('');
  const onlyTextOverlays = textOverlays.filter((t) => t.kind !== 'sticker');
  const selectedOverlay =
    onlyTextOverlays.find((t) => t.id === selectedTextId) || null;

  const filteredPresets = QUICK_TEXT_PRESETS.filter(
    (p) =>
      p.label.toLowerCase().includes(query.trim().toLowerCase()) ||
      p.tag.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-[#f1f3f8]">Text</h4>
        <button
          type="button"
          onClick={() => onAddTextOverlay()}
          className="px-2.5 py-1 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-[11px] font-semibold text-[#f1f3f8] inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3 h-3 text-[#5ce1e6]" />
          <span>Add @ {currentTime.toFixed(1)}s</span>
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[#8b93a5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search text templates"
          className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#f1f3f8] placeholder-[#8b93a5]"
        />
      </div>

      {/* Quick Text Cards */}
      <div className="grid grid-cols-2 gap-1.5">
        {filteredPresets.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onAddTextOverlay(p.label, p.id)}
            className="p-2 rounded-xl bg-[#0d0f13] hover:bg-[#21252e] border border-[#262a34] hover:border-[#ff9340] text-left space-y-1 cursor-pointer transition-colors"
          >
            <div className="text-[10px] font-bold text-[#ff9340] uppercase">
              {p.tag}
            </div>
            <div className="text-[11px] font-bold text-[#f1f3f8] truncate">
              {p.label}
            </div>
          </button>
        ))}
      </div>

      {/* Opening & Ending Titles */}
      <div className="grid grid-cols-1 gap-2 pt-2 border-t border-[#262a34]">
        <label className="flex flex-col gap-1 text-[11px] text-[#8b93a5]">
          Opening title (0s – 2.8s)
          <input
            type="text"
            value={settings.openingTitle}
            onChange={(e) => onUpdateSettings({ openingTitle: e.target.value })}
            placeholder="e.g. Porsche 911 GT3 RS"
            className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2.5 py-1.5 text-xs text-[#f1f3f8]"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-[#8b93a5]">
          Ending text (last 2.8s)
          <input
            type="text"
            value={settings.endingText}
            onChange={(e) => onUpdateSettings({ endingText: e.target.value })}
            placeholder="e.g. Subscribe for weekly car reviews"
            className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2.5 py-1.5 text-xs text-[#f1f3f8]"
          />
        </label>
      </div>

      {/* Standalone Timeline Text Overlays */}
      <div className="pt-2 border-t border-[#262a34] space-y-2">
        <h5 className="text-[10px] font-bold uppercase tracking-wider text-[#8b93a5]">
          Timeline Text Track ({onlyTextOverlays.length})
        </h5>

        {onlyTextOverlays.length === 0 ? (
          <p className="text-xs text-[#8b93a5]">
            No text overlays yet. Click any card above or "+ Add" to place text on Track T1.
          </p>
        ) : (
          <div className="space-y-1.5">
            {onlyTextOverlays.map((item) => {
              const isSel = selectedTextId === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectTextOverlay(item.id)}
                  className={`p-2 rounded-xl border space-y-1.5 cursor-pointer ${
                    isSel
                      ? 'border-[#ff9340] bg-[#21252e]'
                      : 'border-[#262a34] bg-[#21252e]/40'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={item.text}
                      onChange={(e) =>
                        onUpdateTextOverlay(item.id, { text: e.target.value })
                      }
                      className="flex-1 bg-[#0d0f13] border border-[#262a34] rounded px-2 py-1 text-xs text-[#f1f3f8]"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTextOverlay(item.id);
                      }}
                      className="p-1.5 rounded bg-[#0d0f13] text-[#ff6b6b] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex items-center gap-1 text-[10px] text-[#8b93a5]">
                      In
                      <input
                        type="number"
                        step={0.1}
                        value={Number(item.start.toFixed(1))}
                        onChange={(e) =>
                          onUpdateTextOverlay(item.id, {
                            start: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-xs text-[#f1f3f8] font-mono-num"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-[10px] text-[#8b93a5]">
                      Out
                      <input
                        type="number"
                        step={0.1}
                        value={Number(item.end.toFixed(1))}
                        onChange={(e) =>
                          onUpdateTextOverlay(item.id, {
                            end: Math.max(
                              item.start + 0.3,
                              Number(e.target.value) || item.start + 1
                            ),
                          })
                        }
                        className="w-full bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-xs text-[#f1f3f8] font-mono-num"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Style Editor */}
      <div className="pt-2 border-t border-[#262a34] space-y-2">
        <h5 className="text-[10px] font-bold uppercase tracking-wider text-[#8b93a5]">
          {selectedOverlay
            ? `Style ("${selectedOverlay.text.slice(0, 16)}")`
            : 'Default Title Style'}
        </h5>
        <TextStyleEditor
          style={selectedOverlay ? selectedOverlay.style : settings.titleStyle}
          showHorizontal={!!selectedOverlay}
          onChange={(nextStyle) => {
            if (selectedOverlay) {
              onUpdateTextOverlay(selectedOverlay.id, { style: nextStyle });
            } else {
              onUpdateSettings({ titleStyle: nextStyle });
            }
          }}
        />
      </div>
    </div>
  );
};
