import type { CameFrom } from '@lexdraft/types';

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
const HOST = /^[a-z0-9.-]{1,253}$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
/** Visitor / session ids made by the web client (lib/track.ts): 8-64 url-safe characters. */
export const VID = /^[A-Za-z0-9_-]{8,64}$/;

function text(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\p{Cc}/gu, '').trim().slice(0, max);
  return t || undefined;
}

/** Where a sign-up first came from, as the browser reported it (features/came-from.md).
 *  Never blocks a sign-up: anything malformed is dropped, null when nothing is left. */
export function cleanCameFrom(raw: unknown): CameFrom | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: CameFrom = {};
  const ref = text(r.ref, 300)?.toLowerCase();
  if (ref && HOST.test(ref)) out.ref = ref;
  const landing = text(r.landing, 200)?.split(/[?#]/)[0];
  if (landing?.startsWith('/')) out.landing = landing;
  const seen = text(r.firstSeen, 40);
  if (seen && !Number.isNaN(Date.parse(seen))) out.firstSeen = new Date(seen).toISOString();
  for (const k of UTM_KEYS) {
    const v = text(r[k], 100);
    if (v) out[k] = v;
  }
  // Booleans only: the click ids themselves are never kept (admin-analytics.md).
  if (r.fbclid === true) out.fbclid = true;
  if (r.gclid === true) out.gclid = true;
  const refCode = text(r.refCode, 40);
  if (refCode && ID.test(refCode)) out.refCode = refCode;
  // Analytics visitor id: links the sign-up to its visits.
  if (typeof r.vid === 'string' && VID.test(r.vid)) out.vid = r.vid;
  return Object.keys(out).length ? out : null;
}

/** users.came_from / demo_requests.came_from as read back. Sign-ups before
 *  migration 0142 were stored as a JSON *string* inside the jsonb (double
 *  encoded); 0142 repairs them, and this reads either shape. */
export function storedCameFrom(v: unknown): CameFrom | null {
  let x = v;
  if (typeof x === 'string') {
    try { x = JSON.parse(x); } catch { return null; }
  }
  return x && typeof x === 'object' && !Array.isArray(x) ? (x as CameFrom) : null;
}
