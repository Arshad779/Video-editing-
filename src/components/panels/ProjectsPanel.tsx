import React, { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  CloudUpload,
  Download,
  FilePlus2,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useFirebase, type CloudProjectSummary } from '../../contexts/FirebaseContext';
import type { SavedProjectRecord } from '../../types/editor';
import {
  deleteProjectFromIDB,
  getStorageEstimate,
  listProjectsFromIDB,
} from '../../utils/storage';
import { formatTime } from '../../utils/timelineMath';

interface ProjectsPanelProps {
  currentProjectId: string;
  currentProjectName: string;
  onSaveNow: (alsoCloud: boolean) => Promise<void>;
  onLoadProject: (record: SavedProjectRecord) => Promise<void>;
  onNewProject: () => void;
  onExportJSON: () => void;
  onImportJSON: (file: File) => void;
}

export const ProjectsPanel: React.FC<ProjectsPanelProps> = ({
  currentProjectId,
  currentProjectName,
  onSaveNow,
  onLoadProject,
  onNewProject,
  onExportJSON,
  onImportJSON,
}) => {
  const { user, signInWithGoogle, listCloudProjects, deleteCloudProject } =
    useFirebase();
  const [localProjects, setLocalProjects] = useState<SavedProjectRecord[]>([]);
  const [cloudProjects, setCloudProjects] = useState<CloudProjectSummary[]>([]);
  const [storageEst, setStorageEst] = useState<{
    usedMB: number;
    quotaMB: number;
  } | null>(null);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshLists = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [local, est] = await Promise.all([
        listProjectsFromIDB(),
        getStorageEstimate(),
      ]);
      setLocalProjects(local);
      setStorageEst(est);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed reading IndexedDB.');
    }

    if (user) {
      setLoadingCloud(true);
      try {
        const cloud = await listCloudProjects();
        setCloudProjects(cloud);
      } catch (e) {
        setErrorMsg(
          e instanceof Error ? e.message : 'Could not fetch cloud projects.'
        );
      } finally {
        setLoadingCloud(false);
      }
    } else {
      setCloudProjects([]);
    }
  }, [listCloudProjects, user]);

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-base font-bold text-[#f1f3f8]">Projects &amp; Recovery</h4>
        <p className="text-xs text-[#8b93a5] mt-0.5">
          Projects auto-save locally to IndexedDB (including media blobs). Sign in with Google to sync project timelines to Firestore.
        </p>
      </div>

      {/* Primary Project Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void onSaveNow(!!user).then(refreshLists)}
          className="px-3 py-2.5 rounded-xl bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Save Project</span>
        </button>

        <button
          type="button"
          onClick={onNewProject}
          className="px-3 py-2.5 rounded-xl bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <FilePlus2 className="w-3.5 h-3.5 text-[#ff9340]" />
          <span>New Project</span>
        </button>

        <button
          type="button"
          onClick={onExportJSON}
          className="px-3 py-2 rounded-xl bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#5ce1e6]" />
          <span>Export JSON</span>
        </button>

        <label className="px-3 py-2 rounded-xl bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] inline-flex items-center justify-center gap-1.5 cursor-pointer">
          <Upload className="w-3.5 h-3.5 text-[#6ce69c]" />
          <span>Import JSON</span>
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onImportJSON(f);
                e.target.value = '';
              }
            }}
          />
        </label>
      </div>

      {storageEst && (
        <div className="text-[11px] text-[#8b93a5] flex items-center gap-2 font-mono-num">
          <HardDrive className="w-3.5 h-3.5" />
          <span>
            Local IndexedDB used: {storageEst.usedMB} MB / {storageEst.quotaMB} MB
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-[#ff6b6b] bg-[#2a1414] border border-[#ff4d2e]/40 rounded-lg p-2">
          {errorMsg}
        </div>
      )}

      {/* Local IndexedDB Projects */}
      <div className="pt-2 border-t border-[#262a34] space-y-2">
        <div className="flex items-center justify-between">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#8b93a5]">
            Local Saved Projects ({localProjects.length})
          </h5>
          <button
            type="button"
            onClick={() => void refreshLists()}
            className="text-xs text-[#8b93a5] hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Refresh</span>
          </button>
        </div>

        {localProjects.length === 0 ? (
          <p className="text-xs text-[#8b93a5]">
            No local projects saved yet. Active project: {currentProjectName}
          </p>
        ) : (
          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
            {localProjects.map((p) => {
              const isCur = p.id === currentProjectId;
              return (
                <div
                  key={p.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                    isCur
                      ? 'border-[#ff9340] bg-[#21252e]'
                      : 'border-[#262a34] bg-[#21252e]/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#f1f3f8] truncate">
                      {p.name}
                    </div>
                    <div className="text-[10px] text-[#8b93a5] font-mono-num">
                      {p.clipCount} clips · {formatTime(p.durationSec)} ·{' '}
                      {new Date(p.updatedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onLoadProject(p)}
                      className="px-2 py-1 rounded-lg bg-[#0d0f13] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] hover:border-[#ff9340] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3 h-3 text-[#ff9340]" />
                      <span>Load</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void deleteProjectFromIDB(p.id).then(refreshLists)
                      }
                      className="p-1.5 rounded-lg bg-[#0d0f13] border border-[#262a34] text-[#ff6b6b] cursor-pointer"
                      title="Delete local project"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Cloud Synced Projects (Firebase Firestore) */}
      <div className="pt-2 border-t border-[#262a34] space-y-2">
        <div className="flex items-center justify-between">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#8b93a5] flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5 text-[#ff9340]" />
            <span>Cloud Synced Projects</span>
          </h5>
          {user && (
            <button
              type="button"
              onClick={() => void onSaveNow(true).then(refreshLists)}
              className="text-xs text-[#ff9340] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>Sync current</span>
            </button>
          )}
        </div>

        {!user ? (
          <div className="p-3 rounded-xl bg-[#21252e]/50 border border-[#262a34] space-y-2">
            <p className="text-xs text-[#8b93a5]">
              Sign in with Google to back up your project timelines, captions, templates, and editing settings to Firestore across devices.
            </p>
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="px-3 py-2 rounded-xl bg-[#21252e] hover:bg-[#2a2f3a] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] cursor-pointer"
            >
              Sign in with Google
            </button>
          </div>
        ) : loadingCloud ? (
          <p className="text-xs text-[#8b93a5]">Loading cloud projects…</p>
        ) : cloudProjects.length === 0 ? (
          <p className="text-xs text-[#8b93a5]">
            No cloud projects yet. Click &ldquo;Sync current&rdquo; to back up this project.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
            {cloudProjects.map((cp) => (
              <div
                key={cp.id}
                className="p-2.5 rounded-xl border border-[#262a34] bg-[#21252e]/40 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#f1f3f8] truncate">
                    {cp.name}
                  </div>
                  <div className="text-[10px] text-[#8b93a5] font-mono-num">
                    {cp.clipCount} clips · {formatTime(cp.durationSec)} ·{' '}
                    {cp.aspectRatio}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onLoadProject(cp.record)}
                    className="px-2 py-1 rounded-lg bg-[#0d0f13] border border-[#262a34] text-xs font-semibold text-[#f1f3f8] hover:border-[#ff9340] cursor-pointer"
                  >
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void deleteCloudProject(cp.id).then(refreshLists)
                    }
                    className="p-1.5 rounded-lg bg-[#0d0f13] border border-[#262a34] text-[#ff6b6b] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
