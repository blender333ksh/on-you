import imageCompression from 'browser-image-compression';
import { supabase } from './supabase';

const BUCKET_NAME = 'trip-photos';

interface SignedUrlCacheEntry {
  url: string;
  expiresAt: number;
}

const signedUrlCache = new Map<string, SignedUrlCacheEntry>();

export async function compressAndUploadPhoto(
  file: File,
  tripId: string,
  scheduleId: string
): Promise<string> {
  const compressedFile = await imageCompression(file, {
    maxSizeMB: 0.3,
    maxWidthOrHeight: 1600,
    useWebWorker: true,
    fileType: 'image/webp',
    initialQuality: 0.82
  });

  const randomId = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const storagePath = `${tripId}/${scheduleId}/${randomId}.webp`;

  const { error } = await supabase.storage.from(BUCKET_NAME).upload(storagePath, compressedFile, {
    contentType: 'image/webp',
    upsert: false
  });

  if (error) {
    throw error;
  }

  return storagePath;
}

export async function deletePhotoFromStorage(storagePath: string): Promise<void> {
  signedUrlCache.delete(storagePath);
  const { error } = await supabase.storage.from(BUCKET_NAME).remove([storagePath]);
  if (error) {
    throw error;
  }
}

export async function getSignedPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
  const result: Record<string, string> = {};
  const missingPaths: string[] = [];
  const now = Date.now();

  for (const path of uniquePaths) {
    const cached = signedUrlCache.get(path);
    if (cached && cached.expiresAt > now + 60_000) {
      result[path] = cached.url;
    } else {
      missingPaths.push(path);
    }
  }

  if (missingPaths.length === 0) {
    return result;
  }

  const { data, error } = await supabase.storage
    .from(BUCKET_NAME)
    .createSignedUrls(missingPaths, 3600);

  if (error || !data) {
    return result;
  }

  const expiresAt = Date.now() + 3600 * 1000;
  for (const item of data) {
    if (item.path && item.signedUrl) {
      signedUrlCache.set(item.path, {
        url: item.signedUrl,
        expiresAt
      });
      result[item.path] = item.signedUrl;
    }
  }

  return result;
}
