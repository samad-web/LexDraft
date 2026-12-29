/**
 * Visits (sales-team.md, Phase 2): the meeting place from a map link, the
 * haversine distance, and the meeting templates (English + Tamil) pass
 * Meta's checks with the right language in the Wasi body. Pure: no database.
 */
import { describe, expect, it } from 'vitest';
import { arrivalTime, fmtDistance, haversineM, parseMapUrl } from '../sales-team/visits';
import { SALES_TEAM_KEYS, SALES_TEAM_TEMPLATES } from '../sales/templates-sales-team';
import { V2_KEYS } from '../sales/templates-v2';
import { templateSendable } from '../sales/messaging';
import { bodyVariables, buildWasiBody, validateForMeta } from '../sales/wasi-templates.service';

describe('parseMapUrl', () => {
  it.each([
    ['https://www.google.com/maps/@13.0827,80.2707,15z', 13.0827, 80.2707],
    ['https://www.google.com/maps/place/Madras+High+Court/@13.0870,80.2870,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d13.0878!4d80.2876', 13.0878, 80.2876],
    ['https://www.google.com/maps/place/Some+Office/@12.9716,77.5946,15z', 12.9716, 77.5946],
    ['https://maps.google.com/?q=13.0827,80.2707', 13.0827, 80.2707],
    ['https://maps.google.com/maps?q=13.0827%2C80.2707&z=16', 13.0827, 80.2707],
    ['https://www.google.com/maps/search/?api=1&query=11.0168,76.9558', 11.0168, 76.9558],
    ['https://maps.google.com/?ll=9.9252,78.1198&z=14', 9.9252, 78.1198],
    ['https://www.google.com/maps?q=loc:10.7905,78.7047', 10.7905, 78.7047],
    ['https://www.google.com/maps/dir/?api=1&destination=13.05,80.25', 13.05, 80.25],
    ['geo:13.0827,80.2707?z=17', 13.0827, 80.2707],
    ['https://maps.google.com/?q=-33.8688,151.2093', -33.8688, 151.2093],
  ])('%s', (url, lat, lng) => {
    expect(parseMapUrl(url)).toEqual({ lat, lng });
  });

  it.each([
    'https://maps.app.goo.gl/AbCdEf123',
    'https://goo.gl/maps/xyz',
    'https://maps.google.com/?q=Madras+High+Court',
    'https://www.google.com/maps/place/Madras+High+Court',
    'https://maps.google.com/?q=95.0,80.0',
    'https://maps.google.com/?q=13.0,200.0',
    'not a link',
    '',
    null,
    'javascript:alert(1)',
  ])('no coordinates: %s', (url) => {
    expect(parseMapUrl(url as string | null)).toBeNull();
  });
});

describe('haversineM', () => {
  it('is 0 for the same point and symmetric', () => {
    const a = { lat: 13.0827, lng: 80.2707 };
    expect(haversineM(a, a)).toBe(0);
    const b = { lat: 13.0878, lng: 80.2876 };
    expect(haversineM(a, b)).toBeCloseTo(haversineM(b, a), 6);
  });
  it('matches known distances', () => {
    // One degree of latitude ~ 111.2 km.
    expect(haversineM({ lat: 13, lng: 80 }, { lat: 14, lng: 80 })).toBeGreaterThan(111_100);
    expect(haversineM({ lat: 13, lng: 80 }, { lat: 14, lng: 80 })).toBeLessThan(111_300);
    // Chennai Central to Bengaluru City (straight line) ~ 290 km.
    const km = haversineM({ lat: 13.0827, lng: 80.2707 }, { lat: 12.9716, lng: 77.5946 }) / 1000;
    expect(km).toBeGreaterThan(285);
    expect(km).toBeLessThan(295);
    // ~120 m east at Chennai's latitude.
    const m = haversineM({ lat: 13.0827, lng: 80.2707 }, { lat: 13.0827, lng: 80.2718 });
    expect(m).toBeGreaterThan(110);
    expect(m).toBeLessThan(130);
  });
  it('formats distances in plain words', () => {
    expect(fmtDistance(120.4)).toBe('120 m');
    expect(fmtDistance(999)).toBe('999 m');
    expect(fmtDistance(1000)).toBe('1 km');
    expect(fmtDistance(3240)).toBe('3.2 km');
    expect(fmtDistance(12_600)).toBe('13 km');
  });
  it('the arrival time is the start, or 15 minutes from now (rounded up to 5) when that is later', () => {
    const now = new Date('2026-12-30T05:02:00Z');
    expect(arrivalTime(new Date('2026-12-30T06:00:00Z'), now).toISOString()).toBe('2026-12-30T06:00:00.000Z');
    expect(arrivalTime(new Date('2026-12-30T05:00:00Z'), now).toISOString()).toBe('2026-12-30T05:20:00.000Z');
  });
});

describe('templateSendable (readiness = the sender\'s gate)', () => {
  const t = (o: Partial<Parameters<typeof templateSendable>[0]>) => ({ active: true, seed_key: 'sales_team', wasi_status: null, wasi_template: null, ...o });
  it('sales team and v2: approved in both modes; live also needs the Wasi name; off is never', () => {
    for (const seed_key of ['sales_team', 'v2']) {
      expect(templateSendable(t({ seed_key }), 'simulated')).toBe(false);
      expect(templateSendable(t({ seed_key, wasi_status: 'pending' }), 'simulated')).toBe(false);
      expect(templateSendable(t({ seed_key, wasi_status: 'approved' }), 'simulated')).toBe(true);
      expect(templateSendable(t({ seed_key, wasi_status: 'approved' }), 'live')).toBe(false);
      expect(templateSendable(t({ seed_key, wasi_status: 'approved', wasi_template: 'difai_x' }), 'live')).toBe(true);
      expect(templateSendable(t({ seed_key, wasi_status: 'approved', wasi_template: 'difai_x', active: false }), 'live')).toBe(false);
    }
  });
  it('older templates keep their own rule (the 24-hour window decides at send time)', () => {
    expect(templateSendable(t({ seed_key: null }), 'live')).toBe(true);
    expect(templateSendable(t({ seed_key: 'v1', active: false }), 'simulated')).toBe(false);
  });
});

describe('sales team meeting templates', () => {
  it('has an English and a Tamil copy of every button template and nothing else; no key clashes with v2', () => {
    const keys = SALES_TEAM_TEMPLATES.map((t) => t.key);
    for (const k of SALES_TEAM_KEYS) {
      expect(keys).toContain(k);
      expect(keys).toContain(`${k}_ta`);
    }
    // demo_keep_open_ta waits until the flow's reply matching knows Tamil.
    expect(keys).not.toContain('demo_keep_open_ta');
    expect(keys).toHaveLength(SALES_TEAM_KEYS.length * 2);
    expect(keys.filter((k) => V2_KEYS.has(k))).toEqual([]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(SALES_TEAM_TEMPLATES.map((t) => [t.key, t] as const))('%s passes validateForMeta, utility, right language', (_k, t) => {
    expect(validateForMeta(t)).toEqual([]);
    expect(t.category).toBe('UTILITY');
    expect(t.language).toBe(t.key.endsWith('_ta') ? 'ta' : 'en');
    expect(t.body).not.toMatch(/https?:\/\//);
    expect(t.body).not.toMatch(/\bRs\b|₹|discount|offer/i);
    const body = buildWasiBody(t);
    expect(body).toMatchObject({ name: `difai_${t.key}`, category: 'Utility', language: t.language, footer: 'DifAi by Sirah Digital' });
    expect(Object.keys(body.bodyParamExamples).sort()).toEqual(bodyVariables(t.body).sort());
  });

  it('the Tamil copy uses the same variables as the English one', () => {
    for (const t of SALES_TEAM_TEMPLATES.filter((x) => x.key.endsWith('_ta'))) {
      const en = SALES_TEAM_TEMPLATES.find((x) => x.key === t.key.slice(0, -3))!;
      expect(bodyVariables(t.body).sort()).toEqual(bodyVariables(en.body).sort());
    }
  });
});
