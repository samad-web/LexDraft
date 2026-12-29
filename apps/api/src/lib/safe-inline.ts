/**
 * phase3: which uploaded files may open inside the browser on difai.in.
 *
 * Files are served from the app's own origin, so an uploaded .html or .svg
 * opened inline would run its scripts as difai.in (with the user's session).
 * Only types that cannot run script are shown inline (PDF, raster images,
 * audio, video, plain text); everything else downloads as a file.
 */
const INLINE_TYPES = [
  /^application\/pdf$/i,
  /^image\/(png|jpe?g|gif|webp|bmp|heic|heif|avif)$/i,
  /^audio\//i,
  /^video\//i,
  /^text\/plain$/i,
];
const INLINE_EXT = /\.(pdf|png|jpe?g|gif|webp|bmp|heic|heif|avif|mp3|m4a|aac|ogg|opus|wav|webm|mp4|mov|txt)$/i;

export function mayShowInline(contentType: string | null | undefined): boolean {
  const ct = (contentType ?? '').split(';')[0]!.trim();
  return INLINE_TYPES.some((re) => re.test(ct));
}

export function keyMayShowInline(key: string): boolean {
  return INLINE_EXT.test(key);
}

/** The file name a download is saved as (last part of the storage key). */
export function downloadName(key: string): string {
  const last = key.split('/').pop() ?? 'file';
  return last.replace(/^\d{10,}-/, '').replace(/[^\w .()-]+/g, '_').slice(0, 150) || 'file';
}
