import type { CameFrom } from '@lexdraft/types';

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
const HOST = /^[a-z0-9.-]{1,253}$/;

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
  return Object.keys(out).length ? out : null;
}
