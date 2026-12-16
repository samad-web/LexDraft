import type { CameFrom } from '@lexdraft/types';

/** First visit's source saved by the page snippet (seo/came-from.mjs, same key),
 *  sent with the sign-up. Undefined when nothing was saved. */
export function readCameFrom(): CameFrom | undefined {
  try {
    const raw = localStorage.getItem('difai-came-from');
    const v: unknown = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as CameFrom) : undefined;
  } catch {
    return undefined;
  }
}
