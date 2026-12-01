import React, { useState } from 'react';
import { ArrowLeftRight, Check, Search } from 'lucide-react';
import { CLIP_TRANSITION_CARDS } from '../../data/presets';
import type { ProjectSettings, VisualClip } from '../../types/editor';

interface TransitionsPanelProps {
  selectedClip: VisualClip | null;
  settings: ProjectSettings;
  onUpdateClip: (clipId: string, patch: Partial<VisualClip>) => void;
  onApplyTransitionToAll: (trId: string, dur: number) => void;
  onUpdateSettings: (patch: Partial<ProjectSettings>) => void;
}

export const TransitionsPanel: React.FC<TransitionsPanelProps> = ({
  selectedClip,
  settings,
  onUpdateClip,
  onApplyTransitionToAll,
  onUpdateSettings,
}) => {
  const [query, setQuery] = useState('');

  const filtered = CLIP_TRANSITION_CARDS.filter(
    (c) =>
      c.label.toLowerCase().includes(query.trim().toLowerCase()) ||
      c.tag.toLowerCase().includes(query.trim().toLowerCase())
  );

  const activeTr = selectedClip ? selectedClip.tr : 'auto';
  const activeDur = selectedClip ? selectedClip.trDur : settings.transitionDur;

  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-sm font-bold text-[#f1f3f8]">Transitions</h4>
        <p className="text-[11px] text-[#8b93a5] mt-0.5">
          {selectedClip
            ? `Applying entrance transition to "${selectedClip.name}".`
            : 'Select a clip on the timeline (or click ⇄ between clips) to apply.'}
        </p>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[#8b93a5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search transitions"
          className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#f1f3f8] placeholder-[#8b93a5]"
        />
      </div>

      {/* Duration Control */}
      <div className="p-2.5 rounded-xl bg-[#21252e]/60 border border-[#262a34] space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#8b93a5]">Transition Duration</span>
          <span className="font-mono-num font-bold text-[#f1f3f8]">
            {activeDur.toFixed(1)}s
          </span>
        </div>
        <input
          type="range"
          min={0.1}
          max={2.0}
          step={0.1}
          value={activeDur}
          onChange={(e) => {
            const val = Number(e.target.value);
            if (selectedClip) {
              onUpdateClip(selectedClip.id, { trDur: val });
            } else {
              onUpdateSettings({ transitionDur: val });
            }
          }}
          className="w-full"
        />
      </div>

      {/* Visual Transition Grid */}
      <div className="grid grid-cols-2 gap-1.5">
        {filtered.map((card) => {
          const isSelected = activeTr === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                if (selectedClip) {
                  onUpdateClip(selectedClip.id, { tr: card.id });
                } else {
                  onApplyTransitionToAll(card.id, settings.transitionDur);
                }
              }}
              className={`rounded-xl border overflow-hidden text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[#ff9340] ring-1 ring-[#ff9340]'
                  : 'border-[#262a34] hover:border-[#383f4e]'
              }`}
            >
              <div
                className="h-12 w-full relative flex items-center justify-center"
                style={{ background: card.gradient }}
              >
                <ArrowLeftRight className="w-4 h-4 text-white/85 drop-shadow" />
                {isSelected && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#ff4d2e] grid place-items-center text-white">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
              <div className="px-2 py-1.5 bg-[#0d0f13] flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-[#f1f3f8] truncate">
                  {card.label}
                </span>
                <span className="text-[9px] text-[#8b93a5] shrink-0">{card.tag}</span>
              </div>
            </button>
          );
        })}
      </div>

      {selectedClip && (
        <button
          type="button"
          onClick={() => onApplyTransitionToAll(selectedClip.tr, selectedClip.trDur)}
          className="w-full py-2 rounded-xl bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] cursor-pointer"
        >
          Apply to All V1 Clips
        </button>
      )}
    </div>
  );
};
