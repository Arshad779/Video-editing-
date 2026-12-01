import React from 'react';
import { Check, Clapperboard } from 'lucide-react';
import { TEMPLATES_LIBRARY, type TemplatePreset } from '../../data/presets';

interface TemplatesPanelProps {
  activeTemplateId: string;
  onApplyTemplate: (tpl: TemplatePreset) => void;
}

export const TemplatesPanel: React.FC<TemplatesPanelProps> = ({
  activeTemplateId,
  onApplyTemplate,
}) => {
  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-base font-bold text-[#f1f3f8]">Templates Library</h4>
        <p className="text-xs text-[#8b93a5] mt-0.5">
          Switch styles anytime. Your imported photos, videos, script, and manual captions are preserved.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {TEMPLATES_LIBRARY.map((tpl) => {
          const isActive = activeTemplateId === tpl.id;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onApplyTemplate(tpl)}
              className={`group text-left rounded-xl border overflow-hidden transition-all cursor-pointer ${
                isActive
                  ? 'border-[#ff9340] ring-1 ring-[#ff9340] bg-[#21252e]'
                  : 'border-[#262a34] bg-[#21252e]/60 hover:border-[#4b5973]'
              }`}
            >
              {/* Preview Thumbnail */}
              <div
                className="h-20 relative p-2.5 flex flex-col justify-between"
                style={{ background: tpl.previewGradient }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-white/80">
                    {tpl.category}
                  </span>
                  {isActive ? (
                    <span className="w-5 h-5 rounded-full bg-[#ff4d2e] text-white grid place-items-center">
                      <Check className="w-3 h-3" />
                    </span>
                  ) : (
                    <Clapperboard
                      className="w-4 h-4 opacity-70"
                      style={{ color: tpl.accentHex }}
                    />
                  )}
                </div>
                <div className="text-xs font-extrabold tracking-tight text-white drop-shadow">
                  {tpl.n}
                </div>
                <div
                  className="h-0.5 w-10 rounded-full"
                  style={{ backgroundColor: tpl.accentHex }}
                />
              </div>

              <div className="p-2.5 space-y-1">
                <p className="text-[11px] text-[#8b93a5] leading-snug line-clamp-2">
                  {tpl.description}
                </p>
                <div className="text-[10px] text-[#8b93a5] font-mono-num">
                  {tpl.fl} · {tpl.sec}s/scene · {tpl.tr.slice(0, 2).join('/')}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
