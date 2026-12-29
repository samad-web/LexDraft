// handwritten-notes: the pen pad's pages -> images -> POST /api/handwriting/read.
import { api } from './api';

export interface PadStroke { color: string; w: number; pts: Array<[number, number]> }
/** A written sheet (strokes, page-relative 0-1) or a photo of paper notes. */
export interface PadPage { strokes: PadStroke[]; photo?: Blob }

export const blankPage = (): PadPage => ({ strokes: [] });

/** Exported sheet size: about 150 dpi on A4, enough for the reader, small to send. */
export const EXPORT_W = 1240;
export const EXPORT_ASPECT = 1.3;
/** Longest side for photos sent to the reader (Claude scales larger ones down anyway). */
export const PHOTO_MAX_SIDE = 2000;
/** Claude takes images up to 5 MB measured on the base64 text (4/3 of the
 *  file), so one page stays under 3.6 MB as a file (4.8 MB as base64). */
export const MAX_SEND_BYTES = 3.6 * 1024 * 1024;
/** The server takes 16 MB of JSON per request: all pages together stay under
 *  10.5 MB as files (14 MB as base64). */
export const MAX_TOTAL_BYTES = 10.5 * 1024 * 1024;

/** "2 words could not be read…" line shown above the text. */
export function unclearNote(n: number): string {
  if (n <= 0) return '';
  return `${n} ${n === 1 ? 'place is' : 'places are'} marked [unclear]: DifAi could not read ${n === 1 ? 'it' : 'them'} with confidence. Check and correct before using.`;
}

/** Size to draw a photo at so its longest side is at most `max`. */
export function fitWithin(w: number, h: number, max = PHOTO_MAX_SIDE): { w: number; h: number } {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * s), h: Math.round(h * s) };
}

function canvasBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('Could not save the page.'))), type, quality));
}

/** A sheet as a PNG (white background, ink only); a photo scaled down as JPEG,
 *  smaller and smaller until it fits `maxBytes`. */
export async function exportPage(p: PadPage, maxBytes = MAX_SEND_BYTES): Promise<Blob> {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('This device cannot save drawings.');
  if (p.photo) {
    const bmp = await createImageBitmap(p.photo);
    try {
      for (const side of [PHOTO_MAX_SIDE, 1500, 1100]) {
        const { w, h } = fitWithin(bmp.width, bmp.height, side);
        c.width = w; c.height = h;
        ctx.drawImage(bmp, 0, 0, w, h);
        for (const q of [0.85, 0.7, 0.55]) {
          const b = await canvasBlob(c, 'image/jpeg', q);
          if (b.size <= maxBytes) return b;
        }
      }
    } finally {
      bmp.close?.();
    }
    throw new Error('That photo is too large. Take it again a little further away.');
  }
  const w = EXPORT_W; const h = Math.round(EXPORT_W * EXPORT_ASPECT);
  c.width = w; c.height = h;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  for (const s of p.strokes) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = s.color === 'blue' ? '#1a4dd9' : '#121212';
    ctx.lineWidth = Math.max(2, s.w * w);
    ctx.beginPath();
    s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
    if (s.pts.length === 1) ctx.lineTo(s.pts[0]![0] * w + 1, s.pts[0]![1] * h);
    ctx.stroke();
  }
  return canvasBlob(c, 'image/png');
}

export async function blobToBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export type ReadPage = { mime: 'image/png' | 'image/jpeg' | 'image/webp'; dataBase64: string };

/** One page at a time (memory on older iPads), each within its share of the
 *  request size. */
export async function pagesToRead(pages: PadPage[]): Promise<ReadPage[]> {
  const each = Math.min(MAX_SEND_BYTES, Math.floor(MAX_TOTAL_BYTES / Math.max(1, pages.length)));
  const out: ReadPage[] = [];
  for (const p of pages) {
    const b = await exportPage(p, each);
    if (b.size > each) throw new Error('These pages are too large to read together. Read fewer pages at a time.');
    out.push({ mime: (b.type === 'image/jpeg' ? 'image/jpeg' : 'image/png') as ReadPage['mime'], dataBase64: await blobToBase64(b) });
  }
  return out;
}

export interface ReadResult { text: string; unclear: number; pages: number; credits: number }

export function readHandwriting(pages: ReadPage[], hint?: string): Promise<ReadResult> {
  return api.post<ReadResult>('/handwriting/read', { pages, ...(hint ? { hint: hint.slice(0, 500) } : {}) });
}

/** "Handwritten note 29-12-2026 10.42 (2).png" (".jpg" for a photo). */
export function pictureName(d: Date, index: number, count: number, mime = 'image/png'): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}.${p(d.getMinutes())}`;
  return `Handwritten note ${stamp}${count > 1 ? ` (${index + 1})` : ''}.${mime === 'image/jpeg' ? 'jpg' : 'png'}`;
}
