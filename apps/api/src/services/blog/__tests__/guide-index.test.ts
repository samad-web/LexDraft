import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../env', async (orig) => {
  const real = await orig<typeof import('../../../env')>();
  return { ...real, env: { ...real.env, NODE_ENV: 'development', webPublicBaseUrl: 'https://site.test' } };
});

const MIN = 60_000;
let list = ['old-guide'];
const reads = vi.fn(async () => { await Promise.resolve(); return new Response(JSON.stringify({ guides: list.map((slug) => ({ slug })) })); });

describe('isGuide', () => {
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers({ now: 1_000_000_000 }); reads.mockClear(); vi.stubGlobal('fetch', reads); list = ['old-guide']; });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it.each([5, 11])('a guide posted since the list was read %i minutes ago is accepted at the first try', async (min) => {
    const { isGuide } = await import('../guide-index');
    expect(await isGuide('old-guide')).toBe(true);
    list = ['old-guide', 'new-guide'];
    vi.setSystemTime(Date.now() + min * MIN);
    expect(await isGuide('new-guide')).toBe(true);
    expect(reads).toHaveBeenCalledTimes(2);
  });
  it('made-up pages are refused, and read the list again at most once a minute', async () => {
    const { isGuide } = await import('../guide-index');
    for (let i = 0; i < 5; i++) expect(await isGuide('made-up')).toBe(false);
    expect(reads).toHaveBeenCalledTimes(1);
  });
  it('the list was never read: a comment is not lost for that', async () => {
    reads.mockRejectedValueOnce(new Error('down'));
    const { isGuide } = await import('../guide-index');
    expect(await isGuide('any-guide')).toBe(true);
  });
});
