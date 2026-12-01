import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  GitMerge,
  Mic,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  CAPTION_DESIGN_TEMPLATES,
  type CaptionDesignTemplate,
  type CaptionTemplateCategory,
} from '../../data/presets';
import type {
  CaptionItem,
  CaptionWord,
  ProjectSettings,
} from '../../types/editor';
import { buildWordsForEditedText } from '../../utils/asr';
import { TextStyleEditor } from './TextStyleEditor';

interface CaptionsPanelProps {
  captions: CaptionItem[];
  selectedCaptionId: string | null;
  currentTime: number;
  hasSpeechAudio: boolean;
  speechSourceLabel: string;
  settings: ProjectSettings;
  onUpdateSettings: (patch: Partial<ProjectSettings>) => void;
  onApplyCaptionTemplateToAll?: (tpl: CaptionDesignTemplate) => void;
  onSnapshotUndo?: () => void;
  onGenerateFromVoice: () => Promise<void>;
  onCancelGenerateFromVoice: () => void;
  onAddCaptionAtPlayhead: () => void;
  onUpdateCaption: (id: string, patch: Partial<CaptionItem>) => void;
  onApplyCaptionLayoutToAll?: (captionId: string) => void;
  onSplitCaption: (id: string) => void;
  onMergeCaptionWithNext: (id: string) => void;
  onDeleteCaption: (id: string) => void;
  onClearCaptions: () => void;
  onImportSRT: (file: File) => void;
  onExportSRT: () => void;
  asrBusy: boolean;
  asrProgress: string | null;
  asrPercent: number;
  asrError: string | null;
  asrWarning: string | null;
}

const TEMPLATE_CATEGORIES: CaptionTemplateCategory[] = [
  'All',
  'Bold & Pop',
  'Neon & Fire',
  'Minimal & Cine',
  'Retro & Comic',
  'Karaoke & Car',
];

export const CaptionsPanel: React.FC<CaptionsPanelProps> = ({
  captions,
  selectedCaptionId,
  currentTime,
  hasSpeechAudio,
  speechSourceLabel,
  settings,
  onUpdateSettings,
  onApplyCaptionTemplateToAll,
  onSnapshotUndo,
  onGenerateFromVoice,
  onCancelGenerateFromVoice,
  onAddCaptionAtPlayhead,
  onUpdateCaption,
  onApplyCaptionLayoutToAll,
  onSplitCaption,
  onMergeCaptionWithNext,
  onDeleteCaption,
  onClearCaptions,
  onImportSRT,
  onExportSRT,
  asrBusy,
  asrProgress,
  asrPercent,
  asrError,
  asrWarning,
}) => {
  const [expandedWordId, setExpandedWordId] = useState<string | null>(null);
  const [tplCategory, setTplCategory] = useState<CaptionTemplateCategory>('All');
  const [tplQuery, setTplQuery] = useState('');
  const [applyScope, setApplyScope] = useState<'all' | 'selected'>('all');

  const isRtlLang = settings.asrLang === 'urdu' || settings.asrLang === 'arabic';

  const targetCaption = useMemo(() => {
    if (selectedCaptionId) {
      const found = captions.find((c) => c.id === selectedCaptionId);
      if (found) return found;
    }
    return captions.find((c) => currentTime >= c.a && currentTime <= c.b) || null;
  }, [captions, selectedCaptionId, currentTime]);

  const filteredTemplates = useMemo(() => {
    const q = tplQuery.trim().toLowerCase();
    return CAPTION_DESIGN_TEMPLATES.filter((tpl) => {
      if (tplCategory !== 'All' && tpl.category !== tplCategory) return false;
      if (
        q &&
        !tpl.name.toLowerCase().includes(q) &&
        !tpl.category.toLowerCase().includes(q) &&
        !tpl.sample.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tplCategory, tplQuery]);

  const handleApplyCaptionTemplate = (tpl: CaptionDesignTemplate) => {
    const patchStyle = {
      ...settings.captionStyle,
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
    };

    if (applyScope === 'selected' && targetCaption) {
      onSnapshotUndo?.();
      onUpdateCaption(targetCaption.id, {
        karaoke: tpl.karaoke,
        style: {
          ...settings.captionStyle,
          ...(targetCaption.style || {}),
          ...patchStyle,
          x: targetCaption.style?.x ?? 0.5,
          y: targetCaption.style?.y ?? tpl.y,
        },
      });
      return;
    }

    if (onApplyCaptionTemplateToAll) {
      onApplyCaptionTemplateToAll(tpl);
      return;
    }

    onSnapshotUndo?.();
    onUpdateSettings({
      karaoke: tpl.karaoke,
      captionStyle: patchStyle,
    });
  };

  const updateWordItem = (
    cap: CaptionItem,
    wordIdx: number,
    patch: Partial<CaptionWord>
  ) => {
    const words =
      cap.words && cap.words.length
        ? cap.words.map((w) => ({ ...w }))
        : buildWordsForEditedText(cap.text, cap.a, cap.b);
    if (!words[wordIdx]) return;
    words[wordIdx] = { ...words[wordIdx], ...patch };
    const nextText = words
      .map((w) => w.text.trim())
      .filter(Boolean)
      .join(' ');
    const minA = Math.min(...words.map((w) => w.a));
    const maxB = Math.max(...words.map((w) => w.b));
    onUpdateCaption(cap.id, {
      words,
      text: nextText || cap.text,
      a: Number(Math.max(0, minA).toFixed(2)),
      b: Number(Math.max(minA + 0.2, maxB).toFixed(2)),
    });
  };

  const deleteWordItem = (cap: CaptionItem, wordIdx: number) => {
    const words =
      cap.words && cap.words.length
        ? cap.words.map((w) => ({ ...w }))
        : buildWordsForEditedText(cap.text, cap.a, cap.b);
    words.splice(wordIdx, 1);
    if (!words.length) {
      onDeleteCaption(cap.id);
      return;
    }
    onUpdateCaption(cap.id, {
      words,
      text: words.map((w) => w.text).join(' '),
      a: Number(words[0].a.toFixed(2)),
      b: Number(Math.max(words[0].a + 0.2, words[words.length - 1].b).toFixed(2)),
    });
  };

  const pctRounded = Math.max(0, Math.min(100, Math.round(asrPercent)));

  const activeStyleCheck =
    applyScope === 'selected' && targetCaption?.style
      ? targetCaption.style
      : settings.captionStyle;
  const activeKaraokeCheck =
    applyScope === 'selected' && targetCaption && targetCaption.karaoke !== undefined
      ? targetCaption.karaoke
      : Boolean(settings.karaoke);

  const renderTemplateSample = (tpl: CaptionDesignTemplate) => {
    const textShadow = tpl.glitch
      ? `-2px 0 ${tpl.c2}, 2px 0 ${tpl.c3}`
      : tpl.tplId === 'd3' || tpl.tplId === 'comic'
      ? `2px 2px 0 ${tpl.c2}, 0 2px 6px rgba(0,0,0,0.8)`
      : tpl.shadowBlur > 10
      ? `0 0 8px ${tpl.c2}, 0 0 14px ${tpl.c2}`
      : '0 1px 3px rgba(0,0,0,0.92)';

    const baseStyle: React.CSSProperties = {
      fontFamily: `"${tpl.font}", "Noto Sans Arabic", "Noto Sans Devanagari", sans-serif`,
      backgroundColor: tpl.bgEnabled ? tpl.bgColor : 'transparent',
      textShadow: tpl.gradColors ? 'none' : textShadow,
      WebkitTextStroke:
        tpl.outlineWidth >= 0.14 && !tpl.gradColors
          ? `0.6px ${tpl.c2}`
          : undefined,
      borderLeft: tpl.tplId === 'doc' ? `3px solid ${tpl.c2}` : undefined,
      color: tpl.c1,
      ...(tpl.gradColors
        ? {
            backgroundImage: `linear-gradient(90deg, ${tpl.gradColors[0]}, ${tpl.gradColors[1]})`,
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.9))',
          }
        : {}),
    };

    if (tpl.karaoke) {
      const parts = tpl.sample.split(' ');
      if (parts.length >= 2) {
        return (
          <span
            className="text-xs font-extrabold leading-tight truncate px-1.5 py-0.5 rounded"
            style={baseStyle}
          >
            {parts[0]}{' '}
            <span
              style={{
                color: tpl.c3,
                WebkitTextFillColor: tpl.c3,
              }}
            >
              {parts[1]}
            </span>{' '}
            {parts.slice(2).join(' ')}
          </span>
        );
      }
    }

    return (
      <span
        dir="auto"
        className="text-xs font-extrabold leading-tight truncate px-1.5 py-0.5 rounded"
        style={baseStyle}
      >
        {tpl.sample}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-base font-bold text-[#f1f3f8]">Auto Captions</h4>
        <p className="text-xs text-[#8b93a5] mt-0.5">
          Free browser speech-to-text across full video with chunk retry &amp; word timing.
        </p>
      </div>

      {/* Prominent Speech-to-Text Action Card */}
      <div className="p-3 rounded-xl bg-[#21252e]/80 border border-[#262a34] space-y-2.5">
        <button
          type="button"
          onClick={() => void onGenerateFromVoice()}
          disabled={asrBusy}
          className="w-full min-h-[46px] py-3 px-3 rounded-xl bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] hover:brightness-110 text-white text-xs font-extrabold tracking-wide inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer shadow-[0_6px_18px_rgba(255,77,46,0.28)]"
        >
          <Mic className="w-4 h-4 shrink-0" />
          <span>
            {asrBusy
              ? `GENERATING CAPTIONS ${pctRounded}%…`
              : '🎙 AUTO CAPTIONS – GENERATE FROM VOICE'}
          </span>
        </button>

        {/* Detected audio source line */}
        <div className="flex items-center gap-1.5 text-[11px] text-[#8b93a5]">
          <Volume2
            className={`w-3.5 h-3.5 shrink-0 ${
              hasSpeechAudio ? 'text-[#6ce69c]' : 'text-[#ffd06b]'
            }`}
          />
          <span className="truncate">
            Audio Source: <strong className="text-[#f1f3f8]">{speechSourceLabel}</strong>
          </span>
        </div>

        {/* Progress Bar with Cancel & Retry Controls */}
        {(asrBusy || asrProgress || asrError || asrWarning) && (
          <div className="bg-[#0d0f13] border border-[#262a34] rounded-lg p-2.5 space-y-2">
            {(asrBusy || asrProgress) && (
              <>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#ff9340] font-bold">
                    Generating captions {pctRounded}%
                  </span>
                  <span className="font-mono-num text-[#f1f3f8] shrink-0">
                    {pctRounded}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={pctRounded}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-2 w-full rounded-full bg-[#21252e] overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#ff4d2e] to-[#ff9340] transition-all duration-200"
                    style={{ width: `${Math.max(4, pctRounded)}%` }}
                  />
                </div>
                {asrProgress && (
                  <p className="text-[10.5px] text-[#8b93a5] leading-snug break-words">
                    {asrProgress}
                  </p>
                )}
              </>
            )}

            {asrWarning && (
              <div className="text-[11px] text-[#ffd06b] bg-[#29200e] border border-[#ffd06b]/40 rounded-md p-2 leading-relaxed">
                {asrWarning}
              </div>
            )}

            {asrError && (
              <div className="text-[11px] text-[#ff8b8b] bg-[#2a1414] border border-[#ff4d2e]/45 rounded-md p-2 leading-relaxed">
                {asrError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              {asrBusy && (
                <button
                  type="button"
                  onClick={onCancelGenerateFromVoice}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#2a1414] hover:bg-[#3d1c1c] border border-[#ff4d2e]/50 text-[#ff8b8b] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Cancel</span>
                </button>
              )}
              {!asrBusy && (asrError || asrWarning || asrProgress) && (
                <button
                  type="button"
                  onClick={() => void onGenerateFromVoice()}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#ff9340]/50 text-[#ff9340] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Speech Recognition Controls */}
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
            Spoken language
            <select
              value={settings.asrLang}
              onChange={(e) => {
                const lang = e.target.value;
                onUpdateSettings({
                  asrLang: lang,
                  captionStyle:
                    lang === 'urdu' || lang === 'arabic'
                      ? {
                          ...settings.captionStyle,
                          font: 'Noto Sans Arabic',
                          align: 'right',
                        }
                      : lang === 'hindi'
                      ? {
                          ...settings.captionStyle,
                          font: 'Noto Sans Devanagari',
                          align: 'center',
                        }
                      : settings.captionStyle,
                });
              }}
              className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
            >
              <option value="auto">Auto Detect (Recommended)</option>
              <option value="english">English</option>
              <option value="urdu">Urdu (RTL اردو)</option>
              <option value="hindi">Hindi (हिन्दी)</option>
              <option value="punjabi">Punjabi</option>
              <option value="russian">Russian</option>
              <option value="arabic">Arabic (RTL العربية)</option>
              <option value="spanish">Spanish</option>
              <option value="french">French</option>
              <option value="german">German</option>
              <option value="turkish">Turkish</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
            Whisper model
            <select
              value={settings.asrModel}
              onChange={(e) =>
                onUpdateSettings({
                  asrModel: e.target.value as ProjectSettings['asrModel'],
                })
              }
              className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
            >
              <option value="tiny">Tiny (Fastest)</option>
              <option value="base">Base (Balanced)</option>
              <option value="small">Small (Best Accuracy)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
            Words per caption
            <select
              value={settings.wordsPerCaption}
              onChange={(e) =>
                onUpdateSettings({ wordsPerCaption: Number(e.target.value) })
              }
              className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8]"
            >
              <option value={1}>1 word (Pop)</option>
              <option value={3}>3 words</option>
              <option value={5}>5 words</option>
              <option value={7}>7 words</option>
              <option value={10}>10 words</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs text-[#8b93a5]">
            Sync offset (sec)
            <input
              type="number"
              step={0.1}
              value={settings.captionOffset}
              onChange={(e) =>
                onUpdateSettings({ captionOffset: Number(e.target.value) || 0 })
              }
              className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1.5 text-xs text-[#f1f3f8] font-mono-num"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-xs text-[#f1f3f8] cursor-pointer pt-0.5">
          <input
            type="checkbox"
            checked={settings.karaoke}
            onChange={(e) => onUpdateSettings({ karaoke: e.target.checked })}
            className="accent-[#ff4d2e]"
          />
          <span>Word-by-word highlight (Karaoke)</span>
        </label>
      </div>

      {/* Caption Templates Gallery (45 styles) */}
      <div className="pt-2 border-t border-[#262a34] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#8b93a5]">
            Caption Templates ({CAPTION_DESIGN_TEMPLATES.length})
          </h5>
          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#0d0f13] border border-[#262a34] text-[10px] font-semibold">
            <button
              type="button"
              onClick={() => setApplyScope('all')}
              className={`px-2 py-0.5 rounded-md cursor-pointer ${
                applyScope === 'all'
                  ? 'bg-[#ff4d2e] text-white'
                  : 'text-[#8b93a5] hover:text-[#f1f3f8]'
              }`}
            >
              All
            </button>
            <button
              type="button"
              disabled={!targetCaption}
              onClick={() => setApplyScope('selected')}
              title={
                targetCaption
                  ? `Apply only to: "${targetCaption.text}"`
                  : 'Select or seek to a caption first'
              }
              className={`px-2 py-0.5 rounded-md cursor-pointer disabled:opacity-40 ${
                applyScope === 'selected' && targetCaption
                  ? 'bg-[#ff4d2e] text-white'
                  : 'text-[#8b93a5] hover:text-[#f1f3f8]'
              }`}
            >
              Selected
            </button>
          </div>
        </div>

        {/* Search + Category filter tabs */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8b93a5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={tplQuery}
            onChange={(e) => setTplQuery(e.target.value)}
            placeholder="Search 45+ caption templates (neon, glitch, fire...)"
            className="w-full bg-[#0d0f13] border border-[#262a34] rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#f1f3f8] placeholder-[#8b93a5]"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {TEMPLATE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setTplCategory(cat)}
              className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                tplCategory === cat
                  ? 'bg-[#ff4d2e]/15 border-[#ff4d2e] text-[#ff9340]'
                  : 'bg-[#0d0f13] border-[#262a34] text-[#8b93a5] hover:text-[#f1f3f8]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
          {filteredTemplates.map((tpl) => {
            const active =
              activeStyleCheck.tplId === tpl.tplId &&
              (activeStyleCheck.c1 || '').toLowerCase() === tpl.c1.toLowerCase() &&
              activeStyleCheck.font === tpl.font &&
              activeKaraokeCheck === tpl.karaoke;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyCaptionTemplate(tpl)}
                className={`text-left rounded-xl overflow-hidden border transition-colors cursor-pointer ${
                  active
                    ? 'border-[#ff4d2e] ring-1 ring-[#ff4d2e]'
                    : 'border-[#262a34] hover:border-[#8b93a5]/60'
                }`}
              >
                <div
                  className="h-11 px-2 flex items-center justify-center text-center overflow-hidden"
                  style={{ background: tpl.previewBg }}
                >
                  {renderTemplateSample(tpl)}
                </div>
                <div className="px-2 py-1 bg-[#191c22] flex items-center justify-between gap-1">
                  <span className="text-[10.5px] font-semibold text-[#f1f3f8] truncate">
                    {tpl.name}
                  </span>
                  {tpl.karaoke && (
                    <span className="text-[9px] text-[#ff9340] font-semibold shrink-0">
                      Sync
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Manual & SRT Actions */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={onAddCaptionAtPlayhead}
          className="px-2 py-2 rounded-xl bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-[#6ce69c] shrink-0" />
          <span>Add @ {currentTime.toFixed(1)}s</span>
        </button>

        <label className="px-2 py-2 rounded-xl bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] inline-flex items-center justify-center gap-1 cursor-pointer">
          <Upload className="w-3.5 h-3.5 text-[#5ce1e6] shrink-0" />
          <span>Import .SRT</span>
          <input
            type="file"
            accept=".srt,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onImportSRT(f);
                e.target.value = '';
              }
            }}
          />
        </label>

        <button
          type="button"
          onClick={onExportSRT}
          disabled={!captions.length}
          className="px-2 py-2 rounded-xl bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] disabled:opacity-40 inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#ffd06b] shrink-0" />
          <span>Export .SRT</span>
        </button>
      </div>

      {/* Style Customizer */}
      <div className="pt-2 border-t border-[#262a34] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#8b93a5]">
            Customize Font, Color, Align &amp; Animation
          </h5>
          {selectedCaptionId && onApplyCaptionLayoutToAll && (
            <button
              type="button"
              onClick={() => onApplyCaptionLayoutToAll(selectedCaptionId)}
              className="text-[11px] font-semibold text-[#ff9340] hover:underline shrink-0 cursor-pointer"
            >
              Apply to all captions
            </button>
          )}
        </div>
        <TextStyleEditor
          style={settings.captionStyle}
          showHorizontal
          onChange={(captionStyle) => onUpdateSettings({ captionStyle })}
        />
      </div>

      {/* Editable Subtitle & Word Timing List */}
      <div className="pt-2 border-t border-[#262a34] space-y-2">
        <div className="flex items-center justify-between">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#8b93a5]">
            Timed Subtitles ({captions.length})
          </h5>
          {captions.length > 0 && (
            <button
              type="button"
              onClick={onClearCaptions}
              className="text-xs text-[#ff6b6b] hover:underline cursor-pointer"
            >
              Clear all
            </button>
          )}
        </div>

        <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
          {captions.map((c, idx) => {
            const isSel = selectedCaptionId === c.id;
            const isExpanded = expandedWordId === c.id;
            const words =
              c.words && c.words.length
                ? c.words
                : buildWordsForEditedText(c.text, c.a, c.b);
            const hasRtl = /[\u0590-\u08FF]/.test(c.text);

            return (
              <div
                key={c.id}
                className={`rounded-xl border border-[#262a34] bg-[#191c22] p-1.5 space-y-1.5 ${
                  isSel ? 'ring-1 ring-[#ff9340]' : ''
                }`}
              >
                <div className="grid grid-cols-[24px_1fr_48px_48px] gap-1 items-center">
                  <button
                    type="button"
                    onClick={() => setExpandedWordId(isExpanded ? null : c.id)}
                    className="w-6 h-7 rounded-md bg-[#0d0f13] border border-[#262a34] flex items-center justify-center text-[#8b93a5] hover:text-[#f1f3f8] cursor-pointer"
                    title="Edit individual words & timestamps"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <input
                    type="text"
                    dir={hasRtl || isRtlLang ? 'rtl' : 'auto'}
                    value={c.text}
                    onChange={(e) =>
                      onUpdateCaption(c.id, {
                        text: e.target.value,
                        words: buildWordsForEditedText(e.target.value, c.a, c.b),
                      })
                    }
                    className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-2 py-1 text-xs text-[#f1f3f8] min-w-0"
                  />

                  <input
                    type="number"
                    step={0.1}
                    aria-label="Caption start time"
                    value={Number(c.a.toFixed(1))}
                    onChange={(e) => {
                      const nextA = Math.max(0, Number(e.target.value) || 0);
                      const nextB = Math.max(nextA + 0.2, c.b);
                      onUpdateCaption(c.id, {
                        a: nextA,
                        b: nextB,
                        words: buildWordsForEditedText(c.text, nextA, nextB),
                      });
                    }}
                    className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-1 py-1 text-xs text-[#f1f3f8] font-mono-num"
                    title="Start time (sec)"
                  />

                  <input
                    type="number"
                    step={0.1}
                    aria-label="Caption end time"
                    value={Number(c.b.toFixed(1))}
                    onChange={(e) => {
                      const nextB = Math.max(
                        c.a + 0.2,
                        Number(e.target.value) || c.a + 0.5
                      );
                      onUpdateCaption(c.id, {
                        b: nextB,
                        words: buildWordsForEditedText(c.text, c.a, nextB),
                      });
                    }}
                    className="bg-[#0d0f13] border border-[#262a34] rounded-lg px-1 py-1 text-xs text-[#f1f3f8] font-mono-num"
                    title="End time (sec)"
                  />
                </div>

                {/* Split / Merge / Delete Subtitle Action Row */}
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => onSplitCaption(c.id)}
                    className="px-2 py-0.5 rounded-md bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-[10px] font-semibold text-[#5ce1e6] inline-flex items-center gap-1 cursor-pointer"
                    title="Split caption into two segments"
                  >
                    <Scissors className="w-3 h-3" />
                    <span>Split</span>
                  </button>
                  {idx < captions.length - 1 && (
                    <button
                      type="button"
                      onClick={() => onMergeCaptionWithNext(c.id)}
                      className="px-2 py-0.5 rounded-md bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-[10px] font-semibold text-[#d08bff] inline-flex items-center gap-1 cursor-pointer"
                      title="Merge with next caption"
                    >
                      <GitMerge className="w-3 h-3" />
                      <span>Merge</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteCaption(c.id)}
                    className="px-2 py-0.5 rounded-md bg-[#21252e] hover:bg-[#2d1616] border border-[#262a34] text-[10px] font-semibold text-[#ff6b6b] inline-flex items-center gap-1 cursor-pointer"
                    title="Delete subtitle"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>

                {/* Expandable Word-Level Timing Editor */}
                {isExpanded && (
                  <div className="pl-2 pt-1 border-t border-[#262a34]/70 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8b93a5]">
                      Word-level Timestamps
                    </div>
                    {words.map((w, wi) => (
                      <div
                        key={wi}
                        className="grid grid-cols-[1fr_50px_50px_24px] gap-1 items-center"
                      >
                        <input
                          type="text"
                          dir="auto"
                          value={w.text}
                          onChange={(e) =>
                            updateWordItem(c, wi, { text: e.target.value })
                          }
                          className="bg-[#0d0f13] border border-[#262a34] rounded px-1.5 py-0.5 text-[11px] text-[#f1f3f8]"
                        />
                        <input
                          type="number"
                          step={0.05}
                          value={Number(w.a.toFixed(2))}
                          onChange={(e) =>
                            updateWordItem(c, wi, {
                              a: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="bg-[#0d0f13] border border-[#262a34] rounded px-1 py-0.5 text-[11px] text-[#f1f3f8] font-mono-num"
                        />
                        <input
                          type="number"
                          step={0.05}
                          value={Number(w.b.toFixed(2))}
                          onChange={(e) =>
                            updateWordItem(c, wi, {
                              b: Math.max(
                                w.a + 0.05,
                                Number(e.target.value) || w.a + 0.2
                              ),
                            })
                          }
                          className="bg-[#0d0f13] border border-[#262a34] rounded px-1 py-0.5 text-[11px] text-[#f1f3f8] font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() => deleteWordItem(c, wi)}
                          className="p-1 rounded bg-[#21252e] hover:bg-[#2d1616] text-[#ff6b6b] cursor-pointer"
                          title="Delete word"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
