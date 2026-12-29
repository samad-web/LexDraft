import type { CameFrom } from '@lexdraft/types';
import { visitorId } from './track';

/** First visit's source saved by the page snippet (seo/came-from.mjs, same key),
 *  sent with the sign-up (and the demo booking), plus the analytics visitor id
 *  that links it to its visits (admin-analytics.md). Undefined when nothing is known. */
export function readCameFrom(): CameFrom | undefined {
  let saved: CameFrom | undefined;
  try {
    const raw = localStorage.getItem('difai-came-from');
    const v: unknown = raw ? JSON.parse(raw) : null;
    saved = v && typeof v === 'object' && !Array.isArray(v) ? (v as CameFrom) : undefined;
  } catch {
    saved = undefined;
  }
  const vid = visitorId();
  return vid ? { ...saved, vid } : saved;
}
