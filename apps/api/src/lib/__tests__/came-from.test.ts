import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanCameFrom, storedCameFrom } from '../came-from';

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

describe('cleanCameFrom: analytics link (admin-analytics.md)', () => {
  it('keeps the visitor id, click-id booleans and a ?ref= code', () => {
    expect(cleanCameFrom({ vid: 'v_abcdefgh1234', fbclid: true, gclid: true, refCode: 'adv-ravi' }))
      .toEqual({ vid: 'v_abcdefgh1234', fbclid: true, gclid: true, refCode: 'adv-ravi' });
  });
  it('drops click-id values, malformed ids and codes', () => {
    expect(cleanCameFrom({ fbclid: 'IwAR0abc', gclid: 1, vid: 'short', refCode: 'has space' })).toBeNull();
    expect(cleanCameFrom({ vid: 'x'.repeat(65) })).toBeNull();
  });
});

describe('came_from is stored as a jsonb object, read back either way', () => {
  it('storedCameFrom reads an object, and the double-encoded string from before 0142', () => {
    const cf = { ref: 'www.google.com', utm_source: 'meta', vid: 'v_abcdefgh1234' };
    expect(storedCameFrom(cf)).toEqual(cf);
    expect(storedCameFrom(JSON.stringify(cf))).toEqual(cf);
    for (const bad of [null, undefined, '', 'not json', '"x"', '[1]', 42, []]) expect(storedCameFrom(bad)).toBeNull();
  });

  // The analyst found every users.came_from row was a JSON string: the insert
  // passed JSON.stringify(...) and the driver encoded that string again.
  it('the sign-up and demo writes hand the driver an object (sql.json), not a JSON string', () => {
    const src = (f: string) => readFileSync(join(__dirname, '..', '..', 'services', f), 'utf8');
    const auth = src('auth.service.ts');
    expect(auth).toMatch(/record\.cameFrom \? tx\.json\(record\.cameFrom/);
    expect(auth).not.toMatch(/JSON\.stringify\(record\.cameFrom\)/);
    const demo = src('demo-booking.service.ts');
    // Saved with the booking row itself, inside the slot lock (sales-team.md).
    expect(demo).toMatch(/input\.cameFrom \? tx\.json\(input\.cameFrom/);
    expect(demo).not.toMatch(/JSON\.stringify\(input\.cameFrom\)/);
  });
});
