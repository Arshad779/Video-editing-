import React, { useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { STICKERS_LIBRARY } from '../../data/presets';
import type { TextOverlayItem } from '../../types/editor';

interface StickersPanelProps {
  stickers: TextOverlayItem[];
  selectedId: string | null;
  currentTime: number;
  onAddSticker: (stickerId: string) => void;
  onSelectSticker: (id: string) => void;
  onUpdateSticker: (id: string, patch: Partial<TextOverlayItem>) => void;
  onDeleteSticker: (id: string) => void;
}

export const StickersPanel: React.FC<StickersPanelProps> = ({
  stickers,
  selectedId,
  currentTime,
  onAddSticker,
  onSelectSticker,
  onUpdateSticker,
  onDeleteSticker,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('All');

  const categories = ['All', 'Motorsport', 'Badge', 'Callout', 'Social'];
  const filtered = STICKERS_LIBRARY.filter((s) => {
    const matchCat = category === 'All' || s.category === category;
    const matchQ =
      s.label.toLowerCase().includes(query.trim().toLowerCase()) ||
      s.badge.toLowerCase().includes(query.trim().toLowerCase());
    return matchCat && matchQ;
  });

  const selectedSticker = stickers.find((s) => s.id === selectedId) || null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-[#f1f3f8]">Stickers</h4>
        <span className="text-[11px] font-mono-num text-[#8b93a5]">
          @ {currentTime.toFixed(1)}s
        </span>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[#8b93a5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search stickers & badges"
          className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#f1f3f8] placeholder-[#8b93a5]"
        />
      </div>

      {/* Category tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              category === cat
                ? 'bg-[#ff4d2e]/15 text-[#ff9340] border border-[#ff4d2e]/50'
                : 'bg-[#21252e] text-[#8b93a5] border border-[#262a34] hover:text-[#f1f3f8]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Sticker Cards Grid */}
      <div className="grid grid-cols-2 gap-1.5">
        {filtered.map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => onAddSticker(st.id)}
            className="group p-2 rounded-xl bg-[#0d0f13] hover:bg-[#21252e] border border-[#262a34] hover:border-[#ff9340] flex flex-col items-center justify-between gap-2 cursor-pointer transition-colors"
          >
            <div className="w-full py-2 grid place-items-center">
              {st.imageSrc ? (
                <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/25 bg-[#121c62] shadow">
                  <img
                    src={st.imageSrc}
                    alt={st.label}
                    className="w-full h-full object-cover scale-[1.68]"
                  />
                </div>
              ) : (
                <span
                  className="px-2.5 py-1 rounded-full text-[11px] font-extrabold tracking-wide whitespace-nowrap border"
                  style={{
                    backgroundColor: st.bg,
                    borderColor: st.accent,
                    color: st.id === 'live' ? '#111827' : '#ffffff',
                  }}
                >
                  {st.badge}
                </span>
              )}
            </div>
            <div className="w-full flex items-center justify-between text-[10px] text-[#8b93a5]">
              <span className="truncate">{st.label}</span>
              <Plus className="w-3 h-3 text-[#ff9340] opacity-75 group-hover:opacity-100 shrink-0" />
            </div>
          </button>
        ))}
      </div>

      {/* Selected / Active Stickers on Timeline */}
      {stickers.length > 0 && (
        <div className="pt-2 border-t border-[#262a34] space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#8b93a5]">
            Active Stickers ({stickers.length})
          </div>
          {stickers.map((item) => {
            const isSel = selectedId === item.id;
            return (
              <div
                key={item.id}
                onClick={() => onSelectSticker(item.id)}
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
                      onUpdateSticker(item.id, { text: e.target.value })
                    }
                    className="flex-1 bg-[#0d0f13] border border-[#262a34] rounded px-2 py-1 text-xs text-[#f1f3f8]"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSticker(item.id);
                    }}
                    className="p-1.5 rounded bg-[#0d0f13] text-[#ff6b6b] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                {isSel && selectedSticker && (
                  <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px] text-[#8b93a5]">
                    <label>
                      X ({Math.round(selectedSticker.style.x * 100)}%)
                      <input
                        type="range"
                        min={10}
                        max={90}
                        value={Math.round(selectedSticker.style.x * 100)}
                        onChange={(e) =>
                          onUpdateSticker(selectedSticker.id, {
                            style: {
                              ...selectedSticker.style,
                              x: Number(e.target.value) / 100,
                            },
                          })
                        }
                        className="w-full"
                      />
                    </label>
                    <label>
                      Y ({Math.round(selectedSticker.style.y * 100)}%)
                      <input
                        type="range"
                        min={10}
                        max={90}
                        value={Math.round(selectedSticker.style.y * 100)}
                        onChange={(e) =>
                          onUpdateSticker(selectedSticker.id, {
                            style: {
                              ...selectedSticker.style,
                              y: Number(e.target.value) / 100,
                            },
                          })
                        }
                        className="w-full"
                      />
                    </label>
                    <label>
                      Size
                      <input
                        type="range"
                        min={3}
                        max={12}
                        value={Math.round(selectedSticker.style.size * 100)}
                        onChange={(e) =>
                          onUpdateSticker(selectedSticker.id, {
                            style: {
                              ...selectedSticker.style,
                              size: Number(e.target.value) / 100,
                            },
                          })
                        }
                        className="w-full"
                      />
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
