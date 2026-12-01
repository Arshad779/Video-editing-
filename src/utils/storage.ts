import type {
  CaptionItem,
  MediaKind,
  SavedProjectRecord,
} from '../types/editor';

const DB_NAME = 'reelstudio_idb';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_ASSETS = 'assets';
const PREFS_KEY = 'reelstudio_prefs_v1';

export interface StoredAssetRecord {
  id: string;
  name: string;
  mimeType: string;
  kind: MediaKind;
  size: number;
  blob: Blob;
  createdAt: number;
}

export interface LocalPrefs {
  snapEnabled?: boolean;
  timelineZoom?: number;
  timelineHeight?: number;
}

export function loadLocalPrefs(): LocalPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? (JSON.parse(raw) as LocalPrefs) : {};
  } catch {
    return {};
  }
}

export function saveLocalPrefs(patch: Partial<LocalPrefs>): void {
  try {
    const cur = loadLocalPrefs();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...cur, ...patch }));
  } catch {
    // ignore small storage issues
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        db.createObjectStore(STORE_ASSETS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveAssetToIDB(asset: StoredAssetRecord): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ASSETS, 'readwrite');
    tx.objectStore(STORE_ASSETS).put(asset);
    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      const err = tx.error;
      if (err && err.name === 'QuotaExceededError') {
        reject(
          new Error(
            'Browser storage quota exceeded. Existing projects were preserved; remove unused large videos or export JSON.'
          )
        );
      } else {
        reject(err || new Error('Failed saving media asset to IndexedDB'));
      }
    };
  });
}

export async function getAssetFromIDB(id: string): Promise<StoredAssetRecord | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ASSETS, 'readonly');
    const req = tx.objectStore(STORE_ASSETS).get(id);
    req.onsuccess = () => resolve(req.result as StoredAssetRecord | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function saveProjectToIDB(project: SavedProjectRecord): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      const err = tx.error;
      if (err && err.name === 'QuotaExceededError') {
        reject(
          new Error(
            'Storage limit reached. Could not save project without risking existing projects.'
          )
        );
      } else {
        reject(err || new Error('Failed saving project to IndexedDB'));
      }
    };
  });
}

export async function getProjectFromIDB(
  id: string
): Promise<SavedProjectRecord | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => resolve(req.result as SavedProjectRecord | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function listProjectsFromIDB(): Promise<SavedProjectRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      const list = (req.result as SavedProjectRecord[]) || [];
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteProjectFromIDB(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getStorageEstimate(): Promise<{
  usedMB: number;
  quotaMB: number;
} | null> {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      return {
        usedMB: Math.round(((est.usage || 0) / (1024 * 1024)) * 10) / 10,
        quotaMB: Math.round(((est.quota || 0) / (1024 * 1024)) * 10) / 10,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

/* ---------- SRT Import & Export ---------- */

function formatSrtTime(sec: number): string {
  const s = Math.max(0, sec);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const ms = Math.round((s - Math.floor(s)) * 1000);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(
    ss
  ).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function captionsToSRT(captions: CaptionItem[]): string {
  return captions
    .map(
      (c, i) =>
        `${i + 1}\n${formatSrtTime(c.a)} --> ${formatSrtTime(c.b)}\n${c.text.trim()}\n`
    )
    .join('\n');
}

function parseSrtTime(raw: string): number {
  const m = raw.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!m) return 0;
  return (
    Number(m[1]) * 3600 +
    Number(m[2]) * 60 +
    Number(m[3]) +
    Number(m[4].padEnd(3, '0').slice(0, 3)) / 1000
  );
}

export function parseSRT(srtText: string): CaptionItem[] {
  const blocks = srtText.replace(/\r/g, '').trim().split(/\n\s*\n/);
  const out: CaptionItem[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length < 2) continue;
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;
    const [aStr, bStr] = lines[timeLineIdx].split('-->');
    const a = parseSrtTime(aStr);
    const b = Math.max(a + 0.2, parseSrtTime(bStr));
    const text = lines.slice(timeLineIdx + 1).join(' ').trim();
    if (text) {
      out.push({
        id: 'cap_' + Math.random().toString(36).slice(2, 9),
        text,
        a,
        b,
      });
    }
  }
  return out;
}
