/**
 * Which pages are guides. The website build writes /guide-index.json
 * (GuideIndex in packages/types/src/blog-manager.ts); the API reads it from
 * DifAi's own site, so page views of /pricing or a made-up slug in an event
 * never count as a blog. Kept for 10 minutes; an old copy is used when the
 * site does not answer. Null = never reached: the caller then falls back to
 * the guides readers did something on.
 */
import { z } from 'zod';
import { env } from '../../env';
import { SLUG } from '../../lib/guide-input';
import { logger } from '../../logger';

const FRESH_MS = 10 * 60_000;
const RETRY_MS = 60_000;
const MAX_GUIDES = 5000;

const Shape = z.object({ guides: z.array(z.object({ slug: z.string().regex(SLUG) })).max(MAX_GUIDES) });

let slugs: string[] | null = null;
let nextAt = 0;
let triedAt = 0;
let loading: Promise<void> | null = null;

async function load(): Promise<void> {
  triedAt = Date.now();
  try {
    const r = await fetch(`${env.webPublicBaseUrl.replace(/\/+$/, '')}/guide-index.json`, { signal: AbortSignal.timeout(4000), redirect: 'error' });
    if (!r.ok) throw Object.assign(new Error('not ok'), { code: `http_${r.status}` });
    slugs = [...new Set(Shape.parse(await r.json()).guides.map((g) => g.slug))];
    nextAt = Date.now() + FRESH_MS;
  } catch (err) {
    nextAt = Date.now() + RETRY_MS;
    logger.warn({ reason: String((err as { code?: unknown }).code ?? (err as Error).name) }, 'guide index not read');
  }
}

export async function guideSlugs(): Promise<string[] | null> {
  // Tests set the list themselves; they never reach for a website.
  if (env.NODE_ENV === 'test' || Date.now() < nextAt) return slugs;
  loading ??= load().finally(() => { loading = null; });
  // With an old copy in hand nobody waits for the new one.
  if (!slugs) await loading;
  return slugs;
}

/** Whether a reader may write on this page. True when the list was never read: a real comment is not lost for that. */
export async function isGuide(slug: string): Promise<boolean> {
  let known = await guideSlugs();
  // A guide posted in the last minutes is not in the kept copy yet.
  // guideSlugs may have just begun a new read: wait for that one, or start one at most once a minute.
  if (known && !known.includes(slug) && env.NODE_ENV !== 'test' && (loading || Date.now() - triedAt > RETRY_MS)) {
    loading ??= load().finally(() => { loading = null; });
    await loading;
    known = slugs;
  }
  return !known || known.includes(slug);
}

/** Tests only. */
export function _setGuideSlugs(v: string[] | null): void { slugs = v; }
