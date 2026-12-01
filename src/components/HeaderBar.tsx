import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Download,
  LogIn,
  LogOut,
  Save,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import type { AspectRatioOption, TabId } from '../types/editor';

interface HeaderBarProps {
  projectName: string;
  onRenameProject: (name: string) => void;
  onImportMedia: () => void;
  onNewProject: () => void;
  onSaveProject: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSplit: () => void;
  onDelete: () => void;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  onAutoEdit: () => void;
  onExport: () => void;
  onOpenTab: (tab: TabId) => void;
  onSetAspectRatio: (ar: AspectRatioOption) => void;
  aspectRatio: AspectRatioOption;
  snapEnabled: boolean;
  onToggleSnap: () => void;
  inspectorOpenMobile: boolean;
  onToggleInspectorMobile: () => void;
  statusMessage: string;
  statusError: boolean;
  progressPct: number;
  exporting: boolean;
  lastSavedLabel: string;
}

type MenuKey = 'file' | 'edit' | 'view' | 'project' | 'export' | 'help' | null;

export const HeaderBar: React.FC<HeaderBarProps> = ({
  projectName,
  onRenameProject,
  onImportMedia,
  onNewProject,
  onSaveProject,
  onUndo,
  onRedo,
  onSplit,
  onDelete,
  canUndo,
  canRedo,
  hasSelection,
  onAutoEdit,
  onExport,
  onOpenTab,
  onSetAspectRatio,
  aspectRatio,
  snapEnabled,
  onToggleSnap,
  inspectorOpenMobile,
  onToggleInspectorMobile,
  statusMessage,
  statusError,
  progressPct,
  exporting,
  lastSavedLabel,
}) => {
  const { user, authBusy, signInWithGoogle, signOutUser } = useFirebase();
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, []);

  const menuBtnCls = (key: Exclude<MenuKey, null>) =>
    `px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
      openMenu === key
        ? 'bg-[#21252e] text-[#f1f3f8]'
        : 'text-[#8b93a5] hover:text-[#f1f3f8] hover:bg-[#21252e]/60'
    }`;

  const itemCls =
    'w-full text-left px-3 py-1.5 text-xs text-[#f1f3f8] hover:bg-[#ff4d2e]/20 hover:text-[#ff9340] flex items-center justify-between gap-4 cursor-pointer disabled:opacity-40';

  return (
    <>
      <header className="flex-none z-30 bg-[#111318] border-b border-[#262a34] px-2.5 sm:px-3 py-1.5 pt-[calc(6px+env(safe-area-inset-top,0px))]">
        <div className="flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
          {/* Brand + NLE Top Menus */}
          <div ref={menuWrapRef} className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0 relative">
            <div className="w-7 h-7 rounded-lg overflow-hidden border border-white/25 bg-[#121c62] shadow-sm shrink-0">
              <img
                src="/assets/aistudio/Is-CapCut-over-_9b9a62c6.webp"
                alt="CapCut Icon"
                className="w-full h-full object-cover scale-[1.68]"
              />
            </div>
            <span className="font-display font-extrabold text-sm sm:text-[15px] tracking-tight text-[#f1f3f8] whitespace-nowrap shrink-0 sm:mr-1">
              CapCut
            </span>

            <nav aria-label="Studio menu" className="hidden md:flex items-center gap-0.5">
              {/* File */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'file' ? null : 'file'))}
                  className={menuBtnCls('file')}
                >
                  File
                </button>
                {openMenu === 'file' && (
                  <div className="absolute left-0 top-full mt-1 w-52 rounded-xl bg-[#191c22] border border-[#262a34] shadow-2xl py-1 z-50">
                    <button type="button" onClick={() => { setOpenMenu(null); onImportMedia(); }} className={itemCls}>
                      <span>Import Media...</span>
                      <span className="text-[10px] text-[#8b93a5]">Ctrl+I</span>
                    </button>
                    <button type="button" onClick={() => { setOpenMenu(null); onSaveProject(); }} className={itemCls}>
                      <span>Save Project</span>
                      <span className="text-[10px] text-[#8b93a5]">Ctrl+S</span>
                    </button>
                    <button type="button" onClick={() => { setOpenMenu(null); onNewProject(); }} className={itemCls}>
                      <span>New Project</span>
                    </button>
                    <div className="my-1 border-t border-[#262a34]" />
                    <button type="button" onClick={() => { setOpenMenu(null); onOpenTab('proj'); }} className={itemCls}>
                      <span>Open Projects &amp; Recovery</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Edit */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'edit' ? null : 'edit'))}
                  className={menuBtnCls('edit')}
                >
                  Edit
                </button>
                {openMenu === 'edit' && (
                  <div className="absolute left-0 top-full mt-1 w-52 rounded-xl bg-[#191c22] border border-[#262a34] shadow-2xl py-1 z-50">
                    <button type="button" disabled={!canUndo} onClick={() => { setOpenMenu(null); onUndo(); }} className={itemCls}>
                      <span>Undo</span>
                      <span className="text-[10px] text-[#8b93a5]">Ctrl+Z</span>
                    </button>
                    <button type="button" disabled={!canRedo} onClick={() => { setOpenMenu(null); onRedo(); }} className={itemCls}>
                      <span>Redo</span>
                      <span className="text-[10px] text-[#8b93a5]">Ctrl+Y</span>
                    </button>
                    <div className="my-1 border-t border-[#262a34]" />
                    <button type="button" onClick={() => { setOpenMenu(null); onSplit(); }} className={itemCls}>
                      <span>Split Clip at Playhead</span>
                      <span className="text-[10px] text-[#8b93a5]">S</span>
                    </button>
                    <button type="button" disabled={!hasSelection} onClick={() => { setOpenMenu(null); onDelete(); }} className={itemCls}>
                      <span>Delete Selected</span>
                      <span className="text-[10px] text-[#8b93a5]">Del</span>
                    </button>
                  </div>
                )}
              </div>

              {/* View */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'view' ? null : 'view'))}
                  className={menuBtnCls('view')}
                >
                  View
                </button>
                {openMenu === 'view' && (
                  <div className="absolute left-0 top-full mt-1 w-52 rounded-xl bg-[#191c22] border border-[#262a34] shadow-2xl py-1 z-50">
                    {(['16:9', '9:16', '1:1', '4:5'] as AspectRatioOption[]).map((ar) => (
                      <button
                        key={ar}
                        type="button"
                        onClick={() => { setOpenMenu(null); onSetAspectRatio(ar); }}
                        className={itemCls}
                      >
                        <span>Canvas Ratio {ar}</span>
                        {aspectRatio === ar && <span className="text-[#ff9340]">●</span>}
                      </button>
                    ))}
                    <div className="my-1 border-t border-[#262a34]" />
                    <button type="button" onClick={() => { setOpenMenu(null); onToggleSnap(); }} className={itemCls}>
                      <span>Magnetic Snapping</span>
                      <span className="text-[10px] text-[#ff9340]">{snapEnabled ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Project */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'project' ? null : 'project'))}
                  className={menuBtnCls('project')}
                >
                  Project
                </button>
                {openMenu === 'project' && (
                  <div className="absolute left-0 top-full mt-1 w-52 rounded-xl bg-[#191c22] border border-[#262a34] shadow-2xl py-1 z-50">
                    <button type="button" onClick={() => { setOpenMenu(null); onAutoEdit(); }} className={itemCls}>
                      <span>Smart Auto Edit</span>
                    </button>
                    <button type="button" onClick={() => { setOpenMenu(null); onOpenTab('cap'); }} className={itemCls}>
                      <span>Whisper Auto Captions</span>
                    </button>
                    <button type="button" onClick={() => { setOpenMenu(null); onOpenTab('tpl'); }} className={itemCls}>
                      <span>Templates Library</span>
                    </button>
                    <button type="button" onClick={() => { setOpenMenu(null); onOpenTab('proj'); }} className={itemCls}>
                      <span>Saved Projects</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Export */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'export' ? null : 'export'))}
                  className={menuBtnCls('export')}
                >
                  Export
                </button>
                {openMenu === 'export' && (
                  <div className="absolute left-0 top-full mt-1 w-52 rounded-xl bg-[#191c22] border border-[#262a34] shadow-2xl py-1 z-50">
                    <button type="button" onClick={() => { setOpenMenu(null); onExport(); }} className={itemCls}>
                      <span>Quick Export Video</span>
                    </button>
                    <button type="button" onClick={() => { setOpenMenu(null); onOpenTab('exp'); }} className={itemCls}>
                      <span>Export Settings (4K / 1080p)</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Help */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'help' ? null : 'help'))}
                  className={menuBtnCls('help')}
                >
                  Help
                </button>
                {openMenu === 'help' && (
                  <div className="absolute left-0 top-full mt-1 w-52 rounded-xl bg-[#191c22] border border-[#262a34] shadow-2xl py-1 z-50">
                    <button type="button" onClick={() => { setOpenMenu(null); setShowShortcuts(true); }} className={itemCls}>
                      <span>Keyboard Shortcuts</span>
                    </button>
                    <button type="button" onClick={() => { setOpenMenu(null); onOpenTab('cap'); }} className={itemCls}>
                      <span>Auto Captions Guide</span>
                    </button>
                  </div>
                )}
              </div>
            </nav>
          </div>

          {/* Center Project Name + Live Status */}
          <div className="hidden sm:flex items-center gap-2 mx-auto min-w-0">
            <input
              type="text"
              value={projectName}
              onChange={(e) => onRenameProject(e.target.value)}
              maxLength={120}
              aria-label="Project name"
              className="bg-[#0d0f13] border border-[#262a34] focus:border-[#ff4d2e] outline-none rounded-lg px-2.5 py-1 text-xs font-medium text-[#f1f3f8] w-32 lg:w-44 truncate text-center"
            />
            <span
              className={`hidden xl:inline text-[11px] truncate max-w-[300px] ${
                statusError ? 'text-[#ff6b6b]' : 'text-[#8b93a5]'
              }`}
              title={statusMessage}
            >
              {statusMessage}
            </span>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {lastSavedLabel && (
              <button
                type="button"
                onClick={() => onOpenTab('proj')}
                className="hidden xl:inline-flex items-center gap-1 text-[11px] text-[#8b93a5] hover:text-[#f1f3f8] px-1.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Open Projects & Recovery"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{lastSavedLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleInspectorMobile}
              className={`md:hidden px-2 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                inspectorOpenMobile
                  ? 'bg-[#ff4d2e]/20 border-[#ff4d2e] text-[#ff9340]'
                  : 'bg-[#21252e] border-[#303644] text-[#f1f3f8]'
              }`}
              title="Toggle Clip Inspector"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onSaveProject}
              className="px-2 sm:px-2.5 py-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              title="Save Project (IndexedDB + Cloud if signed in)"
            >
              <Save className="w-3.5 h-3.5 text-[#ff9340]" />
              <span className="hidden sm:inline">Save</span>
            </button>

            <button
              type="button"
              onClick={onAutoEdit}
              disabled={exporting}
              className="px-2 sm:px-2.5 py-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-45 cursor-pointer transition-colors"
              title="Smart Auto Edit"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#ff9340]" />
              <span className="hidden sm:inline">Auto</span>
            </button>

            <button
              type="button"
              onClick={onExport}
              disabled={exporting}
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] hover:brightness-110 text-xs font-bold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-45 cursor-pointer transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? 'Exporting…' : 'Export'}</span>
            </button>

            {progressPct > 0 && (
              <div
                className="w-16 h-1.5 bg-[#262a34] rounded-full overflow-hidden shrink-0"
                aria-label="Progress"
              >
                <div
                  className="h-full bg-gradient-to-r from-[#ff4d2e] to-[#ff9340] transition-[width] duration-150"
                  style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }}
                />
              </div>
            )}

            {user ? (
              <div className="flex items-center gap-1 pl-1 border-l border-[#262a34]">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full border border-[#262a34] object-cover"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-[#21252e] border border-[#262a34] grid place-items-center text-[10px] font-bold">
                    {(user.displayName || user.email || 'U')[0].toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  disabled={authBusy}
                  className="p-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-medium text-[#8b93a5] hover:text-[#f1f3f8] inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                  title={`Sign out (${user.email || user.displayName})`}
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={authBusy}
                className="px-2 py-1.5 rounded-lg bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                title="Sign in with Google for Cloud Project Sync"
              >
                <LogIn className="w-3.5 h-3.5 text-[#ff9340]" />
                <span className="hidden lg:inline">Sign in</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact status bar on smaller screens */}
        <div
          className={`xl:hidden mt-1 text-[11px] leading-tight truncate ${
            statusError ? 'text-[#ff6b6b]' : 'text-[#8b93a5]'
          }`}
        >
          {statusMessage}
        </div>
      </header>

      {/* Keyboard Shortcuts Modal */}
      {showShortcuts && (
        <div
          onClick={() => setShowShortcuts(false)}
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#191c22] border border-[#262a34] p-4 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#f1f3f8]">Keyboard Shortcuts</h3>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                className="px-2 py-1 rounded-lg bg-[#21252e] text-xs text-[#8b93a5] hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="space-y-1.5 text-xs text-[#8b93a5] font-mono-num">
              <div className="flex justify-between"><span>Play / Pause</span><span className="text-[#f1f3f8]">Space</span></div>
              <div className="flex justify-between"><span>Step back / forward 1s</span><span className="text-[#f1f3f8]">← / →</span></div>
              <div className="flex justify-between"><span>Jump to Start / End</span><span className="text-[#f1f3f8]">Home / End</span></div>
              <div className="flex justify-between"><span>Split clip at playhead</span><span className="text-[#f1f3f8]">S</span></div>
              <div className="flex justify-between"><span>Select / Razor tool</span><span className="text-[#f1f3f8]">V / B</span></div>
              <div className="flex justify-between"><span>Timeline Zoom in / out</span><span className="text-[#f1f3f8]">+ / -</span></div>
              <div className="flex justify-between"><span>Duplicate clip</span><span className="text-[#f1f3f8]">Ctrl/Cmd + D</span></div>
              <div className="flex justify-between"><span>Undo / Redo</span><span className="text-[#f1f3f8]">Ctrl/Cmd + Z / Y</span></div>
              <div className="flex justify-between"><span>Delete selected</span><span className="text-[#f1f3f8]">Del / Backspace</span></div>
              <div className="flex justify-between"><span>Save project</span><span className="text-[#f1f3f8]">Ctrl/Cmd + S</span></div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
