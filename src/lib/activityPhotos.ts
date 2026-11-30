/**
 * A photo on a saved activity (a walk): the private activity-photos bucket,
 * activities.photo_path = "<user>/<file>". Read through short-lived signed
 * links (the trainee and admins). Needs migration 20261130000001.
 */
import { supabase } from '@/integrations/supabase/client';

const BUCKET = 'activity-photos';
const MAX_PX = 1600;
const SIGNED_SECONDS = 60 * 60;

// activities.photo_path isn't in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** A JPEG of at most 1600px on the long side (the original if it can't be read). */
async function shrink(file: File): Promise<Blob> {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    }).finally(() => setTimeout(() => URL.revokeObjectURL(url), 0));
    const scale = Math.min(1, MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Uploads the photo and puts it on the activity. False when it didn't work. */
export async function attachActivityPhoto(userId: string, activityId: string, file: File): Promise<boolean> {
  const body = await shrink(file);
  const path = `${userId}/${activityId}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: 'image/jpeg' });
  if (error) {
    console.error('[activity photo] upload failed:', error.message);
    return false;
  }
  const { error: e2 } = await db.from('activities').update({ photo_path: path }).eq('id', activityId);
  if (e2) {
    console.error('[activity photo] save failed:', e2.message);
    await supabase.storage.from(BUCKET).remove([path]);
    return false;
  }
  return true;
}

/** Takes the photo off the activity (and deletes the file). */
export async function removeActivityPhoto(activityId: string, path: string) {
  await db.from('activities').update({ photo_path: null }).eq('id', activityId);
  await supabase.storage.from(BUCKET).remove([path]);
}

/** Viewable links for stored paths (path → link). */
export async function activityPhotoUrls(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const list = [...new Set(paths.filter(Boolean))];
  if (!list.length) return out;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(list, SIGNED_SECONDS);
  for (const s of data ?? []) if (s.path && s.signedUrl) out.set(s.path, s.signedUrl);
  return out;
}
