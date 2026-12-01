import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type { SavedProjectRecord } from '../types/editor';

export interface CloudProjectSummary {
  id: string;
  name: string;
  templateId: string;
  aspectRatio: SavedProjectRecord['aspectRatio'];
  durationSec: number;
  clipCount: number;
  updatedAtMs: number;
  record: SavedProjectRecord;
}

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  saveProjectToCloud: (record: SavedProjectRecord) => Promise<void>;
  listCloudProjects: () => Promise<CloudProjectSummary[]>;
  deleteCloudProject: (projectId: string) => Promise<void>;
  syncPreferencesToCloud: (aspectRatio: string, quality: string) => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || 'proj_' + Date.now();
}

function buildSanitizedProjectPayload(
  uid: string,
  record: SavedProjectRecord
) {
  const safeId = sanitizeId(record.id);
  const safeName = (record.name || 'Untitled Car Reel').trim().slice(0, 120) || 'Untitled Car Reel';
  const safeTemplate = (record.templateId || 'mont').slice(0, 64);
  const validAspect = ['16:9', '9:16', '1:1', '4:5', 'custom'].includes(
    record.aspectRatio
  )
    ? record.aspectRatio
    : '16:9';

  return {
    id: safeId,
    ownerId: uid,
    name: safeName,
    templateId: safeTemplate,
    aspectRatio: validAspect,
    durationSec: Math.max(0, Math.min(86400, Number(record.durationSec) || 0)),
    clipCount: Math.max(0, Math.min(500, Math.round(record.clipCount || 0))),
    projectState: {
      settings: record.snapshot.settings,
      visualClips: record.snapshot.visualClips.slice(0, 200),
      textOverlays: record.snapshot.textOverlays.slice(0, 200),
      captions: record.snapshot.captions.slice(0, 500),
      audioClips: record.snapshot.audioClips.slice(0, 100),
      assetManifest: record.assetManifest.slice(0, 250),
      seed: record.snapshot.seed,
    },
  };
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const ensureUserProfile = useCallback(async (u: User) => {
    const path = `users/${u.uid}`;
    const ref = doc(db, 'users', u.uid);
    try {
      const snap = await getDoc(ref);
      const displayName = (u.displayName || 'ReelStudio Creator').slice(0, 120);
      const email = (u.email || '').slice(0, 254);
      const photoURL = (u.photoURL || '').slice(0, 1000);
      if (!snap.exists()) {
        await setDoc(ref, {
          uid: u.uid,
          email,
          displayName,
          photoURL,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u && u.emailVerified) {
        try {
          await ensureUserProfile(u);
        } catch (err) {
          console.error('Failed ensuring user profile:', err);
        }
      }
    });
    return () => unsub();
  }, [ensureUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        await ensureUserProfile(cred.user);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthBusy(false);
    }
  }, [ensureUserProfile]);

  const signOutUser = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const syncPreferencesToCloud = useCallback(
    async (aspectRatio: string, quality: string) => {
      if (!user) return;
      const path = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          preferredAspectRatio: aspectRatio,
          preferredQuality: quality,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const saveProjectToCloud = useCallback(
    async (record: SavedProjectRecord) => {
      if (!user) throw new Error('Sign in with Google to save projects to the cloud.');
      await ensureUserProfile(user);
      const safeId = sanitizeId(record.id);
      const path = `users/${user.uid}/projects/${safeId}`;
      const ref = doc(db, 'users', user.uid, 'projects', safeId);
      const payload = buildSanitizedProjectPayload(user.uid, record);
      try {
        const existing = await getDoc(ref);
        if (!existing.exists()) {
          await setDoc(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            name: payload.name,
            templateId: payload.templateId,
            aspectRatio: payload.aspectRatio,
            durationSec: payload.durationSec,
            clipCount: payload.clipCount,
            projectState: payload.projectState,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [ensureUserProfile, user]
  );

  const listCloudProjects = useCallback(async (): Promise<CloudProjectSummary[]> => {
    if (!user) return [];
    const path = `users/${user.uid}/projects`;
    try {
      const q = query(
        collection(db, 'users', user.uid, 'projects'),
        where('ownerId', '==', user.uid),
        orderBy('updatedAt', 'desc')
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const ps = (data.projectState || {}) as Record<string, unknown>;
        const updatedTs = data.updatedAt as { toMillis?: () => number } | undefined;
        const createdTs = data.createdAt as { toMillis?: () => number } | undefined;
        const updatedAtMs = updatedTs?.toMillis ? updatedTs.toMillis() : Date.now();
        const createdAtMs = createdTs?.toMillis ? createdTs.toMillis() : updatedAtMs;
        const record: SavedProjectRecord = {
          id: String(data.id || d.id),
          name: String(data.name || 'Cloud Project'),
          updatedAt: updatedAtMs,
          createdAt: createdAtMs,
          durationSec: Number(data.durationSec || 0),
          clipCount: Number(data.clipCount || 0),
          aspectRatio: (data.aspectRatio as SavedProjectRecord['aspectRatio']) || '16:9',
          templateId: String(data.templateId || 'mont'),
          assetManifest: Array.isArray(ps.assetManifest) ? ps.assetManifest : [],
          snapshot: {
            settings: ps.settings as SavedProjectRecord['snapshot']['settings'],
            visualClips: Array.isArray(ps.visualClips) ? ps.visualClips : [],
            textOverlays: Array.isArray(ps.textOverlays) ? ps.textOverlays : [],
            captions: Array.isArray(ps.captions) ? ps.captions : [],
            audioClips: Array.isArray(ps.audioClips) ? ps.audioClips : [],
            seed: Number(ps.seed || 3),
          },
        };
        return {
          id: record.id,
          name: record.name,
          templateId: record.templateId,
          aspectRatio: record.aspectRatio,
          durationSec: record.durationSec,
          clipCount: record.clipCount,
          updatedAtMs,
          record,
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }, [user]);

  const deleteCloudProject = useCallback(
    async (projectId: string) => {
      if (!user) return;
      const safeId = sanitizeId(projectId);
      const path = `users/${user.uid}/projects/${safeId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'projects', safeId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        authBusy,
        authError,
        signInWithGoogle,
        signOutUser,
        saveProjectToCloud,
        listCloudProjects,
        deleteCloudProject,
        syncPreferencesToCloud,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
