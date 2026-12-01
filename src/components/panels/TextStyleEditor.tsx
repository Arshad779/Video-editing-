import React from 'react';
import { AlignCenter, AlignLeft, AlignRight } from 'lucide-react';
import {
  TEXT_FONTS,
  TEXT_STYLE_TEMPLATES,
} from '../../data/presets';
import type { TextAlignment, TextStyleConfig } from '../../types/editor';

interface TextStyleEditorProps {
  style: TextStyleConfig;
  onChange: (next: TextStyleConfig) => void;
  showHorizontal?: boolean;
}

export const TextStyleEditor: React.FC<TextStyleEditorProps> = ({
  style,
  onChange,
  showHorizontal = false,
}) => {
  const applyTemplate = (tplId: string) => {
    const T = TEXT_STYLE_TEMPLATES[tplId] || TEXT_STYLE_TEMPLATES.yellow;
    onChange({
      ...style,
      tplId,
      font: T.f || style.font,
      c1: T.c[0],
      c2: T.c[1],
      c3: T.c[2],
      bgEnabled: !!T.bg,
      bgColor: T.bg === 'yt' ? T.c[1] : 'rgba(0,0,0,0.62)',
      outlineWidth: T.st ? T.sw || 0.2 : 0,
      shadowBlur: T.glow ? 16 : 6,
      gradColors: T.grad,
      glitch: Boolean(T.glitch),
    });
  };

  const activeAlign: TextAlignment = style.align || 'center';

  return (
    <div className="grid grid-cols-2 gap-2.5">
      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Template
        <select
          value={style.tplId}
          onChange={(e) => applyTemplate(e.target.value)}
          className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
        >
          {Object.entries(TEXT_STYLE_TEMPLATES).map(([k, v]) => (
            <option key={k} value={k}>
              {v.n}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Font
        <select
          value={style.font}
          onChange={(e) => onChange({ ...style, font: e.target.value })}
          className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
        >
          {TEXT_FONTS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Size ({Math.round(style.size * 100)}%)
        <input
          type="range"
          min={3}
          max={14}
          step={0.5}
          value={Number((style.size * 100).toFixed(1))}
          onChange={(e) =>
            onChange({ ...style, size: Number(e.target.value) / 100 })
          }
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Vertical Y ({Math.round(style.y * 100)}%)
        <input
          type="range"
          min={5}
          max={95}
          value={Math.round(style.y * 100)}
          onChange={(e) =>
            onChange({ ...style, y: Number(e.target.value) / 100 })
          }
        />
      </label>

      {showHorizontal && (
        <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
          Horizontal X ({Math.round((style.x ?? 0.5) * 100)}%)
          <input
            type="range"
            min={10}
            max={90}
            value={Math.round((style.x ?? 0.5) * 100)}
            onChange={(e) =>
              onChange({ ...style, x: Number(e.target.value) / 100 })
            }
          />
        </label>
      )}

      <div className={`flex flex-col gap-1 text-xs text-[#8b93a5] ${showHorizontal ? '' : 'col-span-2'}`}>
        <span>Alignment</span>
        <div className="grid grid-cols-3 gap-1 bg-[#0d0f13] border border-[#262a34] rounded-lg p-0.5">
          {(
            [
              { id: 'left', label: 'Left', icon: AlignLeft },
              { id: 'center', label: 'Center', icon: AlignCenter },
              { id: 'right', label: 'Right', icon: AlignRight },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const isSel = activeAlign === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={`Align ${label}`}
                aria-pressed={isSel}
                onClick={() => onChange({ ...style, align: id })}
                className={`py-1 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                  isSel
                    ? 'bg-[#ff4d2e] text-white'
                    : 'text-[#8b93a5] hover:text-[#f1f3f8]'
                }`}
              >
                <Icon className="w-3 h-3" />
              </button>
            );
          })}
        </div>
      </div>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Animation
        <select
          value={style.anim}
          onChange={(e) =>
            onChange({
              ...style,
              anim: e.target.value as TextStyleConfig['anim'],
            })
          }
          className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
        >
          <option value="pop">Pop-in</option>
          <option value="fade">Fade</option>
          <option value="slideUp">Slide up</option>
          <option value="fadeUp">Fade up</option>
          <option value="type">Typewriter</option>
          <option value="bounce">Bounce</option>
          <option value="slide">Slide in</option>
          <option value="glitch">Glitch RGB</option>
          <option value="zoomOut">Zoom out</option>
          <option value="none">None</option>
        </select>
      </label>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Exit
        <select
          value={style.exitAnim}
          onChange={(e) =>
            onChange({
              ...style,
              exitAnim: e.target.value as TextStyleConfig['exitAnim'],
            })
          }
          className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
        >
          <option value="fade">Fade out</option>
          <option value="slideDown">Slide down</option>
          <option value="none">None</option>
        </select>
      </label>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Text color
        <input
          type="color"
          value={style.c1.startsWith('#') ? style.c1 : '#ffffff'}
          onChange={(e) => onChange({ ...style, c1: e.target.value })}
          className="w-full h-8 rounded-lg border border-[#262a34] bg-[#0d0f13] p-0.5 cursor-pointer"
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Stroke / Accent
        <input
          type="color"
          value={style.c2.startsWith('#') ? style.c2 : '#000000'}
          onChange={(e) => onChange({ ...style, c2: e.target.value })}
          className="w-full h-8 rounded-lg border border-[#262a34] bg-[#0d0f13] p-0.5 cursor-pointer"
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Karaoke highlight
        <input
          type="color"
          value={style.c3.startsWith('#') ? style.c3 : '#ffe14d'}
          onChange={(e) => onChange({ ...style, c3: e.target.value })}
          className="w-full h-8 rounded-lg border border-[#262a34] bg-[#0d0f13] p-0.5 cursor-pointer"
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Background box
        <input
          type="color"
          value={
            style.bgColor?.startsWith('#')
              ? style.bgColor.slice(0, 7)
              : '#0d0f13'
          }
          onChange={(e) => {
            const hex = e.target.value;
            const r = parseInt(hex.slice(1, 3), 16) || 13;
            const g = parseInt(hex.slice(3, 5), 16) || 15;
            const b = parseInt(hex.slice(5, 7), 16) || 19;
            onChange({
              ...style,
              bgColor: `rgba(${r},${g},${b},0.72)`,
              bgEnabled: true,
            });
          }}
          className="w-full h-8 rounded-lg border border-[#262a34] bg-[#0d0f13] p-0.5 cursor-pointer"
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Shadow blur ({style.shadowBlur}px)
        <input
          type="range"
          min={0}
          max={24}
          value={style.shadowBlur}
          onChange={(e) =>
            onChange({ ...style, shadowBlur: Number(e.target.value) })
          }
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
        Stroke width ({Math.round((style.outlineWidth || 0) * 100)}%)
        <input
          type="range"
          min={0}
          max={40}
          value={Math.round((style.outlineWidth || 0) * 100)}
          onChange={(e) =>
            onChange({ ...style, outlineWidth: Number(e.target.value) / 100 })
          }
        />
      </label>

      <label className="flex items-center gap-2 text-xs text-[#f1f3f8] col-span-2 pt-1 cursor-pointer">
        <input
          type="checkbox"
          checked={style.bgEnabled}
          onChange={(e) =>
            onChange({ ...style, bgEnabled: e.target.checked })
          }
          className="accent-[#ff4d2e]"
        />
        <span>Background box behind text</span>
      </label>
    </div>
  );
};
