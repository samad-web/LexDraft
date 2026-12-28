import { describe, expect, it } from 'vitest';
import { docWhen, timeAgo } from '../time-ago';

const now = new Date('2026-12-28T12:00:00');
const at = (msAgo: number) => new Date(now.getTime() - msAgo).toISOString();

describe('quick-win: real "updated" times', () => {
  it('reads like a person would say it', () => {
    expect(timeAgo(at(20_000), now)).toBe('just now');
    expect(timeAgo(at(5 * 60_000), now)).toBe('5 min ago');
    expect(timeAgo(at(3 * 3_600_000), now)).toBe('3 h ago');
    expect(timeAgo(at(26 * 3_600_000), now)).toBe('yesterday');
    expect(timeAgo(at(4 * 86_400_000), now)).toBe('4 days ago');
    expect(timeAgo('2026-12-12T09:00:00', now)).toBe('12 Dec');
    expect(timeAgo('2025-11-03T09:00:00', now)).toBe('3 Nov 2025');
  });

  it('missing or unreadable times give nothing; documents fall back to their label', () => {
    expect(timeAgo(undefined, now)).toBe('');
    expect(timeAgo('not a date', now)).toBe('');
    expect(docWhen({ updated: 'just now' })).toBe('just now');
    expect(docWhen({ createdAt: '2025-11-03T09:00:00', updated: 'just now' })).toBe('3 Nov 2025');
  });
});
