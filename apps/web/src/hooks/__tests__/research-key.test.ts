import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() }, apiClient: { defaults: {}, get: vi.fn() } }));

import { askWithKey, researchKey, RESEARCH_RETRY_WINDOW_MS } from '../useResearch';
import type { ResearchAnswer } from '@lexdraft/types';

// Research retries (2026-12-29): a question asked again before it got an
// answer carries the same Idempotency-Key, so the server charges it once.

const ANSWER = { query: 'bail', answer: 'Bail is the rule.', citations: [] } as unknown as ResearchAnswer;
const inProgress = () => Object.assign(new Error('busy'), { response: { status: 409, data: { error: 'request_in_progress' } } });

describe('researchKey', () => {
  it('a new question gets a new key (the server checks [A-Za-z0-9_-]{8,80})', () => {
    const k = researchKey(null, 'bail', 1000);
    expect(k.key).toMatch(/^research-[0-9a-f-]{36}$/);
    expect(k.key).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
  });

  it('the same question, not answered yet, keeps its key (a retry)', () => {
    const k = researchKey(null, 'bail', 1000);
    expect(researchKey(k, 'bail', 1000 + 60_000).key).toBe(k.key);
  });

  it('an answered question, another question, or an old one gets a new key', () => {
    const k = researchKey(null, 'bail', 1000);
    expect(researchKey({ ...k, answered: true }, 'bail', 2000).key).not.toBe(k.key);
    expect(researchKey(k, 'anticipatory bail', 2000).key).not.toBe(k.key);
    expect(researchKey(k, 'bail', 1000 + RESEARCH_RETRY_WINDOW_MS).key).not.toBe(k.key);
  });
});

describe('askWithKey', () => {
  it('sends the key with the question', async () => {
    const get = vi.fn(async () => ANSWER);
    expect(await askWithKey('bail', 'research-k1', get, 1)).toBe(ANSWER);
    expect(get).toHaveBeenCalledWith('bail', 'research-k1');
  });

  it('"in progress" (the first try is still being answered): waits and asks again with the same key', async () => {
    const get = vi.fn()
      .mockRejectedValueOnce(inProgress())
      .mockRejectedValueOnce(inProgress())
      .mockResolvedValueOnce(ANSWER);
    expect(await askWithKey('bail', 'research-k1', get, 1)).toBe(ANSWER);
    expect(get).toHaveBeenCalledTimes(3);
    expect(get.mock.calls.every((c) => c[1] === 'research-k1')).toBe(true);
  });

  it('other errors are not retried', async () => {
    const get = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { response: { status: 500, data: {} } }));
    await expect(askWithKey('bail', 'research-k1', get, 1)).rejects.toThrow('x');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('gives up after a while when it stays "in progress"', async () => {
    const get = vi.fn().mockRejectedValue(inProgress());
    await expect(askWithKey('bail', 'research-k1', get, 1)).rejects.toThrow('busy');
    expect(get.mock.calls.length).toBeGreaterThan(1);
    expect(get.mock.calls.length).toBeLessThanOrEqual(15);
  });
});
