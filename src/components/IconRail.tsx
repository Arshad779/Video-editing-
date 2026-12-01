import React from 'react';
import {
  ArrowLeftRight,
  Clapperboard,
  Download,
  FolderKanban,
  FolderOpen,
  Gauge,
  MessageSquareText,
  Music2,
  PlaySquare,
  Sliders,
  Sparkles,
  Sticker,
  Type,
  Wand2,
} from 'lucide-react';
import type { TabId } from '../types/editor';

interface IconRailProps {
  activeTab: TabId;
  mobilePanelOpen: boolean;
  onSelectTab: (tab: TabId) => void;
}

const PRIMARY_ITEMS: Array<{
  id: TabId;
  label: string;
  title?: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'media', label: 'Media', icon: FolderOpen },
  { id: 'aud', label: 'Audio', icon: Music2 },
  { id: 'txt', label: 'Text', icon: Type },
  { id: 'txtfx', label: 'Text Effects', title: 'Text Effects', icon: Wand2 },
  { id: 'stk', label: 'Stickers', icon: Sticker },
  { id: 'anim', label: 'Animations', title: 'Clip & Overlay Animations', icon: PlaySquare },
  { id: 'fx', label: 'Effects', icon: Sparkles },
  { id: 'tr', label: 'Transitions', title: 'Transitions', icon: ArrowLeftRight },
  { id: 'flt', label: 'Filters', icon: Sliders },
];

const SECONDARY_ITEMS: Array<{
  id: TabId;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'cap', label: 'Captions', icon: MessageSquareText },
  { id: 'car', label: 'Car Tools', icon: Gauge },
  { id: 'tpl', label: 'Presets', icon: Clapperboard },
  { id: 'proj', label: 'Projects', icon: FolderKanban },
  { id: 'exp', label: 'Export', icon: Download },
];

export const IconRail: React.FC<IconRailProps> = ({
  activeTab,
  mobilePanelOpen,
  onSelectTab,
}) => {
  const renderBtn = (item: {
    id: TabId;
    label: string;
    title?: string;
    icon: React.FC<{ className?: string }>;
  }) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    const isDesktop =
      typeof window === 'undefined' || window.innerWidth >= 768;
    const highlight = isActive && (mobilePanelOpen || isDesktop);

    return (
      <button
        key={item.id}
        type="button"
        title={item.title || item.label}
        onClick={() => onSelectTab(item.id)}
        className={`
          flex flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 min-w-[56px] md:min-w-0 md:w-full
          text-[9.5px] leading-[1.12] font-medium tracking-tight transition-colors cursor-pointer shrink-0 text-center
          ${
            highlight
              ? 'bg-[#232732] text-white shadow-[inset_0_0_0_1px_#343a49]'
              : isActive
              ? 'bg-[#21252e]/70 text-[#ff9340]'
              : 'text-[#8b93a5] hover:text-[#f1f3f8] hover:bg-[#1c1f26]'
          }
        `}
      >
        <Icon className={`w-4 h-4 shrink-0 ${highlight ? 'text-[#ff9340]' : ''}`} />
        <span className="max-w-full break-words">{item.label}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Editor tools"
      className="
        bg-[#14161b] border-[#262a34]
        md:rounded-lg md:border md:flex md:flex-col md:gap-0.5 md:p-1 md:overflow-y-auto md:static md:h-full
        fixed left-0 right-0 bottom-0 z-40 flex flex-row overflow-x-auto border-t
        px-1.5 py-1 pb-[calc(4px+env(safe-area-inset-bottom,0px))]
      "
    >
      {PRIMARY_ITEMS.map(renderBtn)}
      <div className="hidden md:block my-1 border-t border-[#262a34] shrink-0" />
      {SECONDARY_ITEMS.map(renderBtn)}
    </nav>
  );
};
