import type { PhotoItem } from '../types/hub';
import { supabase } from '../lib/supabase.ts';

export const PHOTO_BUCKET = 'player-photos';

export const PHOTO_CATEGORY_LABELS: Record<PhotoItem['category'], string> = {
  equipment: 'Výstroj',
  match: 'Zápas',
  training: 'Tréning',
  tournament: 'Turnaj',
  club: 'Klub',
};

/** Compresses a File/Blob into a compact JPEG data URL (~160 KB typical) using browser canvas. */
export async function compressImageToDataUrl(
  file: File | Blob,
  maxDimension = 1280,
  quality = 0.78,
): Promise<string> {
  if (typeof document === 'undefined') {
    throw new Error('Komprimácia fotiek funguje v prehliadači.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Obrázok sa nepodarilo načítať.'));
      el.src = objectUrl;
    });
    const width = img.naturalWidth || img.width || maxDimension;
    const height = img.naturalHeight || img.height || maxDimension;
    const scale = Math.min(1, maxDimension / Math.max(width, height, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Prehliadač nepodporuje spracovanie obrázkov.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl || '');
  if (!match) throw new Error('Neplatný formát fotky.');
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: match[1] || 'image/jpeg' });
}

/**
 * Uploads a private copy into bucket `player-photos` at path `${userId}/${photoId}.jpg`.
 * RLS restricts every folder to its owner. Returns null when cloud storage is
 * unavailable so the local compressed copy remains usable.
 */
export async function uploadPrivatePhoto(
  userId: string | undefined,
  photoId: string,
  dataUrl: string,
): Promise<{ path: string | null; warning?: string }> {
  if (!userId || !supabase) {
    return {
      path: null,
      warning: userId ? undefined : 'Neprihlásený režim: fotka je uložená iba v tomto zariadení.',
    };
  }
  try {
    const blob = dataUrlToBlob(dataUrl);
    const path = `${userId}/${photoId}.jpg`;
    const { error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
    if (error) {
      return {
        path: null,
        warning: `Fotka je uložená v zariadení; cloud jej zálohovanie teraz zlyhalo (${error.message}).`,
      };
    }
    return { path };
  } catch (err) {
    return {
      path: null,
      warning: `Fotka je uložená v zariadení (${err instanceof Error ? err.message : 'chyba siete'}).`,
    };
  }
}

export async function deletePrivatePhoto(path?: string): Promise<void> {
  if (!path || !supabase) return;
  try {
    await supabase.storage.from(PHOTO_BUCKET).remove([path]);
  } catch {
    // Ignore offline cleanup errors; RLS still protects the folder.
  }
}

const signedCache = new Map<string, { url: string; expiresAt: number }>();

export async function resolvePhotoDisplayUrl(photo: PhotoItem): Promise<string> {
  if (photo.src && photo.src.startsWith('data:')) return photo.src;
  if (!photo.storagePath || !supabase) return photo.src || '';
  const cached = signedCache.get(photo.storagePath);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.url;
  const { data, error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(photo.storagePath, 3600);
  if (error || !data?.signedUrl) return '';
  signedCache.set(photo.storagePath, {
    url: data.signedUrl,
    expiresAt: Date.now() + 3600_000,
  });
  return data.signedUrl;
}

/**
 * Prepares photos for persistence in user_data / localStorage.
 * Keeps local data URLs (fallback & offline), except duplicates that already
 * exist in cloud storage can be trimmed by the export function if needed.
 */
export function sanitizePhotoList(input: unknown): PhotoItem[] {
  if (!Array.isArray(input)) return [];
  const out: PhotoItem[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<PhotoItem>;
    if (typeof item.id !== 'string' || !item.id) continue;
    if (!out.some((p) => p.id === item.id)) {
      out.push({
        id: item.id,
        category: (['equipment', 'match', 'training', 'tournament', 'club'].includes(item.category || '')
          ? item.category
          : 'training') as PhotoItem['category'],
        title: typeof item.title === 'string' && item.title ? item.title : 'Fotografia',
        caption: typeof item.caption === 'string' ? item.caption : undefined,
        date: typeof item.date === 'string' ? item.date : new Date().toISOString().slice(0, 10),
        src: typeof item.src === 'string' ? item.src : '',
        storagePath: typeof item.storagePath === 'string' ? item.storagePath : undefined,
        activityId: typeof item.activityId === 'string' ? item.activityId : undefined,
        matchId: typeof item.matchId === 'string' ? item.matchId : undefined,
        equipmentType: ['racket', 'blade', 'rubber'].includes(item.equipmentType || '')
          ? item.equipmentType
          : undefined,
        equipmentId: typeof item.equipmentId === 'string' ? item.equipmentId : undefined,
        sstzId: typeof item.sstzId === 'string' ? item.sstzId : undefined,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      });
    }
  }
  return out;
}

/**
 * Loads any photo (local data URL or private Storage object) and normalizes it
 * to a compact JPEG data URL so jsPDF can embed it without CORS or MIME issues.
 */
export async function loadPhotoAsJpegDataUrl(photo: PhotoItem): Promise<string> {
  if (photo.src && photo.src.startsWith('data:image/jpeg')) return photo.src;
  const url = photo.src && !photo.src.startsWith('http') ? photo.src : (await resolvePhotoDisplayUrl(photo)) || photo.src;
  if (!url) return '';
  return new Promise<string>((resolve) => {
    const img = new Image();
    if (!url.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1, 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((img.naturalWidth || 600) * scale));
        canvas.height = Math.max(1, Math.round((img.naturalHeight || 450) * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(photo.src || '');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      } catch {
        resolve(photo.src || '');
      }
    };
    img.onerror = () => resolve(photo.src && photo.src.startsWith('data:') ? photo.src : '');
    img.src = url;
  });
}
