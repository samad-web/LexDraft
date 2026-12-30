import { describe, expect, it } from 'vitest';
import { relativeFromIso } from '../time-ago';

// Same words as the web (iPhone walk 13 saw "2h ago" beside "1 h ago").
describe('relativeFromIso', () => {
  const now = new Date('2026-12-30T10:00:00Z');
  it('writes times like the app', () => {
    expect(relativeFromIso('2026-12-30T09:59:40Z', now)).toBe('just now');
    expect(relativeFromIso('2026-12-30T09:25:00Z', now)).toBe('35 min ago');
    expect(relativeFromIso('2026-12-30T07:30:00Z', now)).toBe('2 h ago');
    expect(relativeFromIso('2026-12-29T09:00:00Z', now)).toBe('yesterday');
    expect(relativeFromIso('2026-12-26T09:00:00Z', now)).toBe('4 days ago');
    expect(relativeFromIso('2026-12-12T09:00:00Z', now)).toBe('12 Dec');
    expect(relativeFromIso('2025-12-12T09:00:00Z', now)).toBe('12 Dec 2025');
    expect(relativeFromIso('not a date', now)).toBe('-');
  });
});
