import { describe, expect, it } from 'vitest';
import { cleanCameFrom } from '../came-from';

// features/came-from.md

describe('cleanCameFrom', () => {
  it('keeps a full first visit', () => {
    expect(cleanCameFrom({
      ref: 'www.google.com', landing: '/bail-application-format', firstSeen: '2026-12-16T10:00:00.000Z',
      utm_source: 'whatsapp', utm_medium: 'social', utm_campaign: 'launch', utm_term: 'bail', utm_content: 'v1',
    })).toEqual({
      ref: 'www.google.com', landing: '/bail-application-format', firstSeen: '2026-12-16T10:00:00.000Z',
      utm_source: 'whatsapp', utm_medium: 'social', utm_campaign: 'launch', utm_term: 'bail', utm_content: 'v1',
    });
  });

  it('nothing usable -> null (never an error)', () => {
    for (const raw of [undefined, null, 'google', 42, [], ['a'], {}, { other: 'x' }, { ref: '', landing: '' }]) {
      expect(cleanCameFrom(raw)).toBeNull();
    }
  });

  it('ref must be a bare host name', () => {
    expect(cleanCameFrom({ ref: 'WWW.Google.COM' })).toEqual({ ref: 'www.google.com' });
    expect(cleanCameFrom({ ref: 'https://google.com/search?q=x' })).toBeNull();
    expect(cleanCameFrom({ ref: '<script>' })).toBeNull();
    expect(cleanCameFrom({ ref: 'a'.repeat(300) })).toBeNull();
  });

  it('landing is a DifAi path without query or hash', () => {
    expect(cleanCameFrom({ landing: '/pricing?utm_source=x#top' })).toEqual({ landing: '/pricing' });
    expect(cleanCameFrom({ landing: 'https://evil.example/' })).toBeNull();
    expect(cleanCameFrom({ landing: `/${'a'.repeat(400)}` })!.landing!.length).toBe(200);
  });

  it('firstSeen must be a date, stored as ISO', () => {
    expect(cleanCameFrom({ firstSeen: 'yesterday' })).toBeNull();
    expect(cleanCameFrom({ firstSeen: '2026-12-16' })).toEqual({ firstSeen: '2026-12-16T00:00:00.000Z' });
  });

  it('utm tags are trimmed, capped at 100 and lose control characters; other keys are dropped', () => {
    const r = cleanCameFrom({ utm_source: `  wa\u0000\n${'x'.repeat(200)}  `, utm_medium: 7, evil: 'drop me' });
    expect(r).toEqual({ utm_source: `wa${'x'.repeat(98)}` });
  });
});
