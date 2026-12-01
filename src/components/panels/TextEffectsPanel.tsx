import React, { useState } from 'react';
import { MessageSquareText, Plus, Search, Sparkles } from 'lucide-react';
import { CAPTION_DESIGN_TEMPLATES, TEXT_STYLE_TEMPLATES, makeTextStyle } from '../../data/presets';
import type { ProjectSettings, TextAnimation, TextOverlayItem } from '../../types/editor';

interface TextEffectsPanelProps {
  settings: ProjectSettings;
  selectedTextOverlay: TextOverlayItem | null;
  currentTime: number;
  onUpdateSettings: (patch: Partial<ProjectSettings>) => void;
  onUpdateTextOverlay: (id: string, patch: Partial<TextOverlayItem>) => void;
  onAddStyledText: (tplId: string, label: string) => void;
  onOpenCaptions: () => void;
}

const ANIM_OPTIONS: Array<{ id: TextAnimation; label: string }> = [
  { id: 'pop', label: 'Pop-in' },
  { id: 'fade', label: 'Fade' },
  { id: 'slideUp', label: 'Slide up' },
  { id: 'fadeUp', label: 'Fade Up' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'slide', label: 'Slide' },
  { id: 'type', label: 'Typewriter' },
  { id: 'zoomOut', label: 'Zoom Out' },
];

export const TextEffectsPanel: React.FC<TextEffectsPanelProps> = ({
  settings,
  selectedTextOverlay,
  currentTime,
  onUpdateSettings,
  onUpdateTextOverlay,
  onAddStyledText,
  onOpenCaptions,
}) => {
  const [query, setQuery] = useState('');

  const filteredStyles = Object.entries(TEXT_STYLE_TEMPLATES).filter(([, def]) =>
    def.n.toLowerCase().includes(query.trim().toLowerCase())
  );

  const activeStyle = selectedTextOverlay
    ? selectedTextOverlay.style
    : settings.titleStyle;

  const applyStyleTemplate = (tplId: string) => {
    const built = makeTextStyle(tplId, false);
    if (selectedTextOverlay) {
      onUpdateTextOverlay(selectedTextOverlay.id, {
        style: { ...selectedTextOverlay.style, ...built },
      });
    } else {
      onUpdateSettings({ titleStyle: { ...settings.titleStyle, ...built } });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-[#f1f3f8]">Text Effects</h4>
        <button
          type="button"
          onClick={onOpenCaptions}
          className="px-2 py-1 rounded-lg bg-[#ff4d2e]/15 border border-[#ff4d2e]/50 text-[11px] font-semibold text-[#ff9340] inline-flex items-center gap-1 cursor-pointer"
        >
          <MessageSquareText className="w-3 h-3" />
          <span>Auto Captions</span>
        </button>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[#8b93a5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search text effects"
          className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#f1f3f8] placeholder-[#8b93a5]"
        />
      </div>

      {/* Text Animation Presets */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#8b93a5]">
          Entrance Animation ({selectedTextOverlay ? 'Selected Text' : 'Title Style'})
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {ANIM_OPTIONS.map((a) => {
            const active = activeStyle.anim === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  if (selectedTextOverlay) {
                    onUpdateTextOverlay(selectedTextOverlay.id, {
                      style: { ...selectedTextOverlay.style, anim: a.id },
                    });
                  } else {
                    onUpdateSettings({
                      titleStyle: { ...settings.titleStyle, anim: a.id },
                    });
                  }
                }}
                className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  active
                    ? 'bg-[#ff4d2e]/15 border-[#ff4d2e] text-[#ff9340]'
                    : 'bg-[#21252e] border-[#262a34] text-[#8b93a5] hover:text-[#f1f3f8]'
                }`}
              >
                {a.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Style FX Cards */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#8b93a5]">
          Typography &amp; Glow Presets
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {filteredStyles.map(([id, def]) => {
            const isActive = activeStyle.tplId === id;
            return (
              <div
                key={id}
                className={`rounded-xl border p-2 space-y-1.5 transition-colors ${
                  isActive
                    ? 'border-[#ff9340] bg-[#21252e]'
                    : 'border-[#262a34] bg-[#0d0f13]/90 hover:border-[#383f4e]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => applyStyleTemplate(id)}
                  className="w-full text-center py-2 rounded-lg bg-[#191c22] cursor-pointer overflow-hidden"
                >
                  <span
                    className="text-sm font-extrabold tracking-tight block truncate px-1"
                    style={{
                      color: def.c[0],
                      textShadow: def.glow
                        ? `0 0 10px ${def.c[1]}`
                        : `0 2px 4px rgba(0,0,0,0.9)`,
                    }}
                  >
                    {def.up ? def.n.split(' ')[0].toUpperCase() : def.n.split(' ')[0]}
                  </span>
                </button>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-[#8b93a5] truncate">{def.n}</span>
                  <button
                    type="button"
                    onClick={() => onAddStyledText(id, def.n.toUpperCase())}
                    title={`Add "${def.n}" at ${currentTime.toFixed(1)}s`}
                    className="p-1 rounded bg-[#21252e] hover:bg-[#ff4d2e] text-[#f1f3f8] cursor-pointer shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Link to Caption Templates */}
      <div className="p-2.5 rounded-xl bg-[#21252e]/60 border border-[#262a34] space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#f1f3f8]">
          <Sparkles className="w-3.5 h-3.5 text-[#ff9340]" />
          <span>Caption Templates ({CAPTION_DESIGN_TEMPLATES.length})</span>
        </div>
        <p className="text-[11px] text-[#8b93a5]">
          Generate word-synced multilingual captions from voice in the Captions tab.
        </p>
        <button
          type="button"
          onClick={onOpenCaptions}
          className="w-full py-1.5 rounded-lg bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] text-white text-xs font-bold cursor-pointer"
        >
          Open Whisper Auto Captions
        </button>
      </div>
    </div>
  );
};
