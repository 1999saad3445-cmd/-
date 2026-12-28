import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { VOICE_PRESETS } from '../data/voices';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { StudioHistoryItem } from '../utils/studio';

const VALID_VOICE_IDS = new Set(VOICE_PRESETS.map((v) => v.id));
const DEFAULT_FAVORITES = ['voice-01', 'voice-06', 'voice-16'];
const MAX_HISTORY_DOCS = 40;
const MAX_TEXT_LEN = 4000;
const MAX_DISPLAY_NAME_LEN = 120;
const MAX_EMAIL_LEN = 254;
const MAX_PHOTO_URL_LEN = 500;
const MAX_ID_LEN = 128;

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, MAX_ID_LEN);
}

function sanitizePhotoUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim().slice(0, MAX_PHOTO_URL_LEN);
  return /^https?:\/\/[^\s]+$/.test(trimmed) ? trimmed : '';
}

function sanitizeFavorites(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const unique = new Set<string>();
  for (const item of ids) {
    if (typeof item === 'string' && VALID_VOICE_IDS.has(item)) {
      unique.add(item);
      if (unique.size >= 27) break;
    }
  }
  return Array.from(unique);
}

export async function ensureUserProfile(user: User): Promise<string[]> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeEmail = (user.email || '').trim().slice(0, MAX_EMAIL_LEN);
  const safeName = (user.displayName || safeEmail.split('@')[0] || 'بەکارهێنەر')
    .trim()
    .slice(0, MAX_DISPLAY_NAME_LEN);
  const safePhoto = sanitizePhotoUrl(user.photoURL);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        uid: user.uid,
        email: safeEmail,
        displayName: safeName,
        photoURL: safePhoto,
        favoriteVoiceIds: DEFAULT_FAVORITES,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return DEFAULT_FAVORITES;
    }

    const data = snap.data();
    const existingFavorites = sanitizeFavorites(data.favoriteVoiceIds);
    const profileChanged =
      data.displayName !== safeName ||
      (data.photoURL || '') !== safePhoto ||
      data.email !== safeEmail;

    if (profileChanged && safeEmail) {
      await updateDoc(ref, {
        displayName: safeName,
        photoURL: safePhoto,
        email: safeEmail,
        updatedAt: serverTimestamp(),
      });
    }

    return existingFavorites;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveFavoriteVoiceIds(uid: string, favoriteIds: string[]): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, {
      favoriteVoiceIds: sanitizeFavorites(favoriteIds),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserHistory(uid: string): Promise<StudioHistoryItem[]> {
  const path = `users/${uid}/history`;
  try {
    // Filter by ownerId directly to satisfy security rule resource.data.ownerId check,
    // and sort client-side to avoid requiring a composite index.
    const q = query(
      collection(db, 'users', uid, 'history'),
      where('ownerId', '==', uid),
      limit(MAX_HISTORY_DOCS)
    );
    const snap = await getDocs(q);
    const items: StudioHistoryItem[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const createdAtIso =
        d.createdAt instanceof Timestamp
          ? d.createdAt.toDate().toISOString()
          : typeof d.createdAt === 'string'
            ? d.createdAt
            : new Date().toISOString();
      items.push({
        id: typeof d.id === 'string' ? d.id : docSnap.id,
        mode: d.mode === 'stt' ? 'stt' : 'tts',
        text: typeof d.text === 'string' ? d.text : '',
        voiceId: typeof d.voiceId === 'string' ? d.voiceId : undefined,
        voiceName: typeof d.voiceName === 'string' ? d.voiceName : undefined,
        styleLabel: typeof d.styleLabel === 'string' ? d.styleLabel : undefined,
        language: typeof d.language === 'string' ? d.language : 'ckb',
        durationSec: typeof d.durationSec === 'number' ? d.durationSec : undefined,
        createdAt: createdAtIso,
      });
    });
    return items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addUserHistoryEntry(
  uid: string,
  entry: Omit<StudioHistoryItem, 'createdAt'>
): Promise<void> {
  const safeId = sanitizeId(entry.id) || `${entry.mode}-${Date.now()}`;
  const path = `users/${uid}/history/${safeId}`;
  const ref = doc(db, 'users', uid, 'history', safeId);

  const cleanText = entry.text.trim().slice(0, MAX_TEXT_LEN);
  if (!cleanText) return;

  const payload: Record<string, unknown> = {
    id: safeId,
    ownerId: uid,
    mode: entry.mode === 'stt' ? 'stt' : 'tts',
    text: cleanText,
    language: (entry.language || 'ckb').slice(0, 16),
    createdAt: serverTimestamp(),
  };
  if (entry.voiceId) payload.voiceId = entry.voiceId.slice(0, 32);
  if (entry.voiceName) payload.voiceName = entry.voiceName.slice(0, 80);
  if (entry.styleLabel) payload.styleLabel = entry.styleLabel.slice(0, 120);
  if (typeof entry.durationSec === 'number' && Number.isFinite(entry.durationSec)) {
    payload.durationSec = Math.max(0, Math.min(36000, entry.durationSec));
  }

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserHistoryEntry(uid: string, entryId: string): Promise<void> {
  const safeId = sanitizeId(entryId);
  if (!safeId) return;
  const path = `users/${uid}/history/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'history', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllUserHistory(uid: string, entryIds: string[]): Promise<void> {
  if (entryIds.length === 0) return;
  const path = `users/${uid}/history`;
  try {
    const batch = writeBatch(db);
    for (const id of entryIds.slice(0, MAX_HISTORY_DOCS)) {
      const safeId = sanitizeId(id);
      if (safeId) batch.delete(doc(db, 'users', uid, 'history', safeId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
